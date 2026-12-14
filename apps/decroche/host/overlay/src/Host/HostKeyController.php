<?php

declare(strict_types=1);

namespace App\Host;

use App\Entity\Member;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * A customer's own OpenAI key: look at its state, save or replace it, delete it. Server-side only; the plaintext key is never
 * returned, only a mask like "sk-p…4f9a" and the result of the last check.
 *
 * Who may call it: the app's own pages (same origin) and the SmartVideo shell that frames them, which is a different origin.
 * The shell is allowed explicitly — the configured frame-ancestor origins only, matched exactly, never reflected blindly —
 * and credentialed CORS is answered for those origins. A cross-site form cannot send JSON, and a foreign origin gets 403.
 */
final class HostKeyController
{
    public function __construct(
        private readonly TenantApiKeyStore $keys,
        private readonly Security $security,
        #[Autowire('%env(default:smartsales_frame_ancestors:SMARTSALES_FRAME_ANCESTORS)%')]
        private readonly string $allowedOrigins,
    ) {
    }

    /** CORS preflight for the SmartVideo shell (credentials included, so the origin must be exact). */
    #[Route('/api/host/key', name: 'host_key_preflight', methods: ['OPTIONS'])]
    public function preflight(Request $request): Response
    {
        $response = new Response('', Response::HTTP_NO_CONTENT);
        if (!$this->originAllowed($request)) {
            return $response; // no CORS headers: the browser blocks it, as it should
        }

        return $this->cors($request, $response)
            ->setPublic()
            ->setMaxAge(600);
    }

    #[Route('/api/host/key', name: 'host_key_status', methods: ['GET'])]
    public function status(Request $request): Response
    {
        $tenant = $this->tenant();
        if ($tenant instanceof JsonResponse) {
            return $this->cors($request, $tenant);
        }

        return $this->cors($request, new JsonResponse($this->keys->status($tenant), Response::HTTP_OK, ['Cache-Control' => 'no-store']));
    }

    #[Route('/api/host/key', name: 'host_key_save', methods: ['PUT', 'POST'])]
    public function save(Request $request): Response
    {
        if ($guard = $this->guard($request)) {
            return $this->cors($request, $guard);
        }
        $tenant = $this->tenant();
        if ($tenant instanceof JsonResponse) {
            return $this->cors($request, $tenant);
        }

        $payload = json_decode($request->getContent(), true);
        $key = is_array($payload) && is_string($payload['key'] ?? null) ? $payload['key'] : '';
        if ('' === trim($key)) {
            return $this->cors($request, new JsonResponse(['error' => 'key_missing'], Response::HTTP_BAD_REQUEST));
        }

        try {
            $status = $this->keys->store($tenant, $key);
        } catch (HostSsoException $e) {
            $code = match ($e->reason) {
                'key_rejected' => JsonResponse::HTTP_UNPROCESSABLE_ENTITY,
                'byok_not_configured' => JsonResponse::HTTP_SERVICE_UNAVAILABLE,
                default => JsonResponse::HTTP_BAD_REQUEST,
            };

            return $this->cors($request, new JsonResponse(['error' => $e->reason], $code));
        }

        return $this->cors($request, new JsonResponse($status, Response::HTTP_OK, ['Cache-Control' => 'no-store']));
    }

    #[Route('/api/host/key', name: 'host_key_delete', methods: ['DELETE'])]
    public function delete(Request $request): Response
    {
        if ($guard = $this->guard($request)) {
            return $this->cors($request, $guard);
        }
        $tenant = $this->tenant();
        if ($tenant instanceof JsonResponse) {
            return $this->cors($request, $tenant);
        }
        $this->keys->forget($tenant);

        return $this->cors($request, new JsonResponse($this->keys->status($tenant), Response::HTTP_OK, ['Cache-Control' => 'no-store']));
    }

    private function tenant(): Tenant|JsonResponse
    {
        $user = $this->security->getUser();
        if (!$user instanceof Member) {
            return new JsonResponse(['error' => 'not_signed_in'], JsonResponse::HTTP_UNAUTHORIZED);
        }

        // The request listener resolved the tenant from the database (the session does not carry it, see Member::__serialize).
        $tenant = TenantContext::current() ?? $user->tenant;
        if (!$tenant instanceof Tenant) {
            return new JsonResponse(['error' => 'not_signed_in'], JsonResponse::HTTP_UNAUTHORIZED);
        }

        return $tenant;
    }

    private function guard(Request $request): ?JsonResponse
    {
        if (!str_contains((string) $request->headers->get('Content-Type'), 'application/json')) {
            return new JsonResponse(['error' => 'json_required'], JsonResponse::HTTP_UNSUPPORTED_MEDIA_TYPE);
        }
        if (!$this->originAllowed($request)) {
            return new JsonResponse(['error' => 'cross_origin'], JsonResponse::HTTP_FORBIDDEN);
        }

        return null;
    }

    /** No Origin (curl, server-to-server) and the app's own origin are fine; the framing origins are allow-listed. */
    private function originAllowed(Request $request): bool
    {
        $origin = rtrim((string) $request->headers->get('Origin'), '/');
        if ('' === $origin) {
            return true;
        }
        if ($origin === rtrim($request->getSchemeAndHttpHost(), '/')) {
            return true;
        }

        $allowed = array_filter(array_map('trim', explode(' ', $this->allowedOrigins)));

        return in_array($origin, array_map(static fn (string $o): string => rtrim($o, '/'), $allowed), true);
    }

    /** Echoes the caller's origin only when it is allow-listed (credentials forbid '*'). */
    private function cors(Request $request, Response $response): Response
    {
        $origin = rtrim((string) $request->headers->get('Origin'), '/');
        if ('' !== $origin && $this->originAllowed($request)) {
            $response->headers->set('Access-Control-Allow-Origin', $origin);
            $response->headers->set('Access-Control-Allow-Credentials', 'true');
            $response->headers->set('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS');
            $response->headers->set('Access-Control-Allow-Headers', 'Content-Type');
            $response->headers->set('Vary', 'Origin', false);
        }

        return $response;
    }
}
