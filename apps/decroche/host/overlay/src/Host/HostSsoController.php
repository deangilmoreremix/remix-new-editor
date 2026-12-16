<?php

declare(strict_types=1);

namespace App\Host;

use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;

/**
 * The only way a SmartVideo customer gets into SmartSales AI. netlify/functions/smartsales-session.js mints the link after
 * checking the Clerk session, the `smartsalesai` entitlement and a verified email; this endpoint verifies the link, finds or
 * creates the customer's workspace, signs them in and sends them to the practice call they asked for, or to their home page.
 *
 * There is no form, no password and no registration here. A refusal is a plain 403 with a short reason (never the token).
 */
final class HostSsoController
{
    public function __construct(
        private readonly SsoToken $tokens,
        private readonly TenantProvisioner $provisioner,
        private readonly Security $security,
        private readonly UrlGeneratorInterface $urls,
    ) {
    }

    #[Route('/api/host/sso/exchange', name: 'host_sso_exchange', methods: ['GET', 'POST'])]
    public function exchange(Request $request): Response
    {
        $token = (string) $request->query->get('token', '');
        try {
            $claims = $this->tokens->verify($token);
            $member = $this->provisioner->provision($claims['externalId'], $claims['email'], $claims['name']);
        } catch (HostSsoException $e) {
            // Logged without the token: only the machine-readable reason.
            error_log('[smartsales-sso] refused: '.$e->reason);

            return new Response('This SmartSales AI sign-in link is not valid. Open the studio again from SmartVideo.', Response::HTTP_FORBIDDEN, [
                'Content-Type' => 'text/plain; charset=utf-8',
                'Cache-Control' => 'no-store',
            ]);
        }

        // The studio appends its practice context to this URL (SmartSalesPage.withContext()). The token is single-use and
        // carries none of it, so validate it now, keep it server-side in the session the sign-in is about to create, and let
        // the practice route consume it once. A malformed context never costs the customer their sign-in.
        $practice = null;
        try {
            $practice = HostPracticeContext::fromQuery($request->query->all());
            $practice?->store($request);
        } catch (\Throwable) {
            $practice = null;
        }

        // The rest of this request (the login, the session) runs as the customer, not unscoped.
        TenantContext::set($member->tenant);

        // Programmatic login on the main firewall (the customer never sees a password form), then the practice call they
        // asked for, or the app's home page.
        $this->security->login($member, 'form_login', 'main');

        $target = null !== $practice ? $this->urls->generate('host_practice_start') : '/';

        return new Response('', Response::HTTP_FOUND, ['Location' => $target, 'Cache-Control' => 'no-store']);
    }

    /** The embedded app's session has expired: it asks the page for a fresh link through postMessage (see SmartSalesPage.js). */
    #[Route('/api/host/reauth', name: 'host_reauth', methods: ['GET'])]
    public function reauth(): Response
    {
        $html = <<<'HTML'
<!doctype html><meta charset="utf-8"><title>SmartSales AI</title>
<script>
  try { window.parent.postMessage({ type: 'smartsales:reauth' }, '*'); } catch (e) {}
</script>
<p>Asking SmartVideo for a new sign-in…</p>
HTML;

        return new Response($html, Response::HTTP_OK, ['Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'no-store']);
    }

    /**
     * Server-side sign-out for the framed app: the studio calls this when the SmartVideo session ends (sign-out, entitlement
     * revoked), so the Symfony session, the remember-me cookie and the tenant are gone without waiting for the cookie to age.
     *
     * Same-origin only: a cookie-authenticated POST from another site, or one with no Origin/Sec-Fetch-Site at all, is
     * refused. Idempotent: with no session it answers the same.
     */
    #[Route('/api/host/logout', name: 'host_logout', methods: ['POST'])]
    public function logout(Request $request): Response
    {
        $headers = ['Cache-Control' => 'no-store'];

        $origin = rtrim((string) $request->headers->get('Origin'), '/');
        $site = (string) $request->headers->get('Sec-Fetch-Site');
        $sameOrigin = '' !== $origin ? $origin === rtrim($request->getSchemeAndHttpHost(), '/') : 'same-origin' === $site;
        if (!$sameOrigin) {
            return new JsonResponse(['error' => 'cross_origin'], Response::HTTP_FORBIDDEN, $headers);
        }

        $response = new JsonResponse(['signedIn' => false], Response::HTTP_OK, $headers);
        if (null !== $this->security->getUser()) {
            $logout = $this->security->logout(false);
            // The remember-me cookie is cleared on the logout response; carry it over to this JSON answer.
            foreach ($logout?->headers->getCookies() ?? [] as $cookie) {
                $response->headers->setCookie($cookie);
            }
        }
        if ($request->hasSession()) {
            $request->getSession()->invalidate();
        }
        TenantContext::clear();

        return $response;
    }
}
