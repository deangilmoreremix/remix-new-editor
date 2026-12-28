<?php

declare(strict_types=1);

namespace App\Controller;

use App\Ai\OpenAiKeyException;
use App\Ai\OpenAiKeyResolver;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Exception\BadRequestException;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * The manager's OpenAI key (BYOK): save, replace or clear it. A page of its own, apart from the upstream SettingsController.
 *
 * The key is write-only: the page shows a mask, there is no "show" action and no endpoint returns the plaintext, and every
 * response is `no-store`. Hosted, the key is the signed-in customer's (the resolver routes it to their tenant); standalone, it
 * is the instance's.
 */
#[Route('/settings/ai-key')]
#[IsGranted('ROLE_MANAGER')]
final class AiKeyController extends AbstractController
{
    #[Route('', name: 'settings_ai_key', methods: ['GET', 'POST'])]
    public function __invoke(Request $request, OpenAiKeyResolver $resolver): Response
    {
        if ($request->isMethod('POST')) {
            return $this->noStore($this->update($request, $resolver));
        }

        return $this->noStore($this->render('settings/ai_key.html.twig', [
            'hasStored' => $resolver->hasStored(),
            'masked' => $resolver->masked(),
            'encryptionError' => $resolver->encryptionError(),
            'mode' => $resolver->mode(),
            'keyStatus' => $resolver->keyStatus(),
        ]));
    }

    private function update(Request $request, OpenAiKeyResolver $resolver): Response
    {
        if (!$this->isCsrfTokenValid('settings-ai-key', $request->request->getString('_token'))) {
            throw new BadRequestException('Invalid CSRF token.');
        }

        $action = $request->request->getString('action');
        if ('clear' === $action) {
            $resolver->clear();
            $this->addFlash('success', 'settings.ai_key.cleared');
        } elseif ('save' === $action) {
            try {
                $resolver->save($request->request->getString('key'));
                $this->addFlash('success', 'settings.ai_key.saved');
            } catch (OpenAiKeyException $e) {
                $this->addFlash('error', $e->getMessage());
            }
        } else {
            $this->addFlash('error', 'settings.ai_key.invalid_action');
        }

        return $this->redirectToRoute('settings_ai_key');
    }

    private function noStore(Response $response): Response
    {
        $response->headers->set('Cache-Control', 'no-store, private');
        $response->headers->set('Pragma', 'no-cache');

        return $response;
    }
}
