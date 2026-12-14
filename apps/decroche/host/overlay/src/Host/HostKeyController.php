<?php

declare(strict_types=1);

namespace App\Host;

use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/**
 * A customer's own OpenAI key: look at its state, save or replace it, delete it. Server-side only; the plaintext key is never
 * returned, only a mask like "sk-p…4f9a" and the result of the last check.
 *
 * Same-origin only: the studio is framed by SmartVideo, so state-changing calls must come from the app's own pages. A JSON
 * content type is required and the Origin, when present, must match the app's host (a cross-site form cannot fake either).
 */
final class HostKeyController
{
    public function __construct(
        private readonly TenantApiKeyStore $keys,
    ) {
    }

    #[Route('/api/host/key', name: 'host_key_status', methods: ['GET'])]
    public function status(): JsonResponse
    {
        $tenant = $this->tenant();

        return $tenant instanceof JsonResponse ? $tenant : new JsonResponse($this->keys->status($tenant), JsonResponse::HTTP_OK, ['Cache-Control' => 'no-store']);
    }

    #[Route('/api/host/key', name: 'host_key_save', methods: ['PUT', 'POST'])]
    public function save(Request $request): JsonResponse
    {
        if ($guard = $this->guard($request)) {
            return $guard;
        }
        $tenant = $this->tenant();
        if ($tenant instanceof JsonResponse) {
            return $tenant;
        }

        $payload = json_decode($request->getContent(), true);
        $key = is_array($payload) && is_string($payload['key'] ?? null) ? $payload['key'] : '';
        if ('' === trim($key)) {
            return new JsonResponse(['error' => 'key_missing'], JsonResponse::HTTP_BAD_REQUEST);
        }

        try {
            $status = $this->keys->store($tenant, $key);
        } catch (HostSsoException $e) {
            $code = match ($e->reason) {
                'key_rejected' => JsonResponse::HTTP_UNPROCESSABLE_ENTITY,
                'byok_not_configured' => JsonResponse::HTTP_SERVICE_UNAVAILABLE,
                default => JsonResponse::HTTP_BAD_REQUEST,
            };

            return new JsonResponse(['error' => $e->reason], $code);
        }

        return new JsonResponse($status, JsonResponse::HTTP_OK, ['Cache-Control' => 'no-store']);
    }

    #[Route('/api/host/key', name: 'host_key_delete', methods: ['DELETE'])]
    public function delete(Request $request): JsonResponse
    {
        if ($guard = $this->guard($request)) {
            return $guard;
        }
        $tenant = $this->tenant();
        if ($tenant instanceof JsonResponse) {
            return $tenant;
        }
        $this->keys->forget($tenant);

        return new JsonResponse($this->keys->status($tenant), JsonResponse::HTTP_OK, ['Cache-Control' => 'no-store']);
    }

    /**
     * The signed-in customer's tenant, from the request context (set by HostRequestListener after the firewall resolved the
     * session). Not read from the session's member object: the session deliberately does not serialize the tenant.
     */
    private function tenant(): Tenant|JsonResponse
    {
        $tenant = TenantContext::current();
        if (null === $tenant) {
            return new JsonResponse(['error' => 'not_signed_in'], JsonResponse::HTTP_UNAUTHORIZED);
        }

        return $tenant;
    }

    private function guard(Request $request): ?JsonResponse
    {
        if (!str_contains((string) $request->headers->get('Content-Type'), 'application/json')) {
            return new JsonResponse(['error' => 'json_required'], JsonResponse::HTTP_UNSUPPORTED_MEDIA_TYPE);
        }
        $origin = $request->headers->get('Origin');
        if (null !== $origin && '' !== $origin) {
            $host = $request->getSchemeAndHttpHost();
            if (rtrim($origin, '/') !== rtrim($host, '/')) {
                return new JsonResponse(['error' => 'cross_origin'], JsonResponse::HTTP_FORBIDDEN);
            }
        }

        return null;
    }
}
