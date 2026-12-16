<?php

declare(strict_types=1);

namespace App\Host;

use App\Entity\Member;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * A customer's own OpenAI key: look at its state, save or replace it, delete it. Server-side only; the plaintext key is never
 * returned, only a mask like "sk-p…4f9a" and the result of the last check.
 *
 * Two ways in, both authenticated:
 *   - the app's own pages, with the session cookie (same origin);
 *   - the SmartVideo shell that frames the app, with the short-lived `smartsales-key` token minted by
 *     netlify/functions/smartsales-session.js. The shell is a different origin and Beam's gateway answers every response with
 *     `Access-Control-Allow-Origin: *`, so cookies cannot be used across it (wildcard + credentials is rejected by browsers).
 *     A bearer token is not ambient authority: a hostile page that calls this endpoint has no token, and the token is scoped to
 *     one customer and expires in minutes.
 *
 * Neither path accepts a key in a URL, and no error message ever contains the key.
 */
final class HostKeyController
{
    public function __construct(
        private readonly TenantApiKeyStore $keys,
        private readonly Security $security,
        private readonly TenantRepository $tenants,
        private readonly SsoToken $tokens,
    ) {
    }

    #[Route('/api/host/key', name: 'host_key_status', methods: ['GET'])]
    public function status(Request $request): Response
    {
        $tenant = $this->tenant($request);
        if ($tenant instanceof JsonResponse) {
            return $tenant;
        }

        return new JsonResponse($this->keys->status($tenant), Response::HTTP_OK, ['Cache-Control' => 'no-store']);
    }

    #[Route('/api/host/key', name: 'host_key_save', methods: ['PUT', 'POST'])]
    public function save(Request $request): Response
    {
        if ($guard = $this->guard($request)) {
            return $guard;
        }
        $tenant = $this->tenant($request);
        if ($tenant instanceof JsonResponse) {
            return $tenant;
        }

        $payload = json_decode($request->getContent(), true);
        $key = is_array($payload) && is_string($payload['key'] ?? null) ? $payload['key'] : '';
        if ('' === trim($key)) {
            return new JsonResponse(['error' => 'key_missing'], Response::HTTP_BAD_REQUEST);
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

        return new JsonResponse($status, Response::HTTP_OK, ['Cache-Control' => 'no-store']);
    }

    #[Route('/api/host/key', name: 'host_key_delete', methods: ['DELETE'])]
    public function delete(Request $request): Response
    {
        if ($guard = $this->guard($request)) {
            return $guard;
        }
        $tenant = $this->tenant($request);
        if ($tenant instanceof JsonResponse) {
            return $tenant;
        }
        $this->keys->forget($tenant);

        return new JsonResponse($this->keys->status($tenant), Response::HTTP_OK, ['Cache-Control' => 'no-store']);
    }

    /** A bearer key-token names the customer; otherwise the session does (and the tenant comes from the request listener). */
    private function tenant(Request $request): Tenant|JsonResponse
    {
        $header = (string) $request->headers->get('Authorization');
        if (str_starts_with($header, 'Bearer ')) {
            try {
                $claims = $this->tokens->verify(substr($header, 7), null, SsoToken::AUDIENCE_KEY);
            } catch (HostSsoException) {
                return new JsonResponse(['error' => 'not_signed_in'], Response::HTTP_UNAUTHORIZED);
            }
            $tenant = $this->tenants->findForExternalId($claims['externalId']);
            if (null === $tenant) {
                return new JsonResponse(['error' => 'not_signed_in'], Response::HTTP_UNAUTHORIZED);
            }
            // The bearer names the customer: scope the rest of this request (and, on PostgreSQL, the database session) to them.
            TenantContext::set($tenant);

            return $tenant;
        }

        $user = $this->security->getUser();
        if (!$user instanceof Member) {
            return new JsonResponse(['error' => 'not_signed_in'], Response::HTTP_UNAUTHORIZED);
        }

        // The request listener resolved the tenant from the database (the session does not carry it, see Member::__serialize).
        $tenant = TenantContext::current() ?? $user->tenant;
        if (!$tenant instanceof Tenant) {
            return new JsonResponse(['error' => 'not_signed_in'], JsonResponse::HTTP_UNAUTHORIZED);
        }

        return $tenant;
    }

    /** Mutating requests need JSON; cookie-authenticated ones must be same-origin, a bearer token is its own credential. */
    private function guard(Request $request): ?JsonResponse
    {
        if (!str_contains((string) $request->headers->get('Content-Type'), 'application/json')) {
            return new JsonResponse(['error' => 'json_required'], JsonResponse::HTTP_UNSUPPORTED_MEDIA_TYPE);
        }

        if (str_starts_with((string) $request->headers->get('Authorization'), 'Bearer ')) {
            return null;
        }

        $origin = rtrim((string) $request->headers->get('Origin'), '/');
        if ('' !== $origin && $origin !== rtrim($request->getSchemeAndHttpHost(), '/')) {
            return new JsonResponse(['error' => 'cross_origin'], JsonResponse::HTTP_FORBIDDEN);
        }

        return null;
    }
}
