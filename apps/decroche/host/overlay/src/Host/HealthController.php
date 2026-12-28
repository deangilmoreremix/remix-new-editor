<?php

declare(strict_types=1);

namespace App\Host;

use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/**
 * What Beam (and scripts/beam-deploy-registered.mjs) waits for. No auth, no data beyond "the app answered and the database
 * answered": a health check must not leak configuration or customer state.
 */
final class HealthController
{
    #[Route('/health', name: 'host_health', methods: ['GET'])]
    public function __invoke(EntityManagerInterface $em): JsonResponse
    {
        try {
            $em->getConnection()->executeQuery('SELECT 1')->free();
        } catch (\Throwable) {
            return new JsonResponse(['status' => 'error', 'db' => 'error'], JsonResponse::HTTP_SERVICE_UNAVAILABLE, ['Cache-Control' => 'no-store']);
        }

        return new JsonResponse(['status' => 'ok', 'db' => 'ok'], JsonResponse::HTTP_OK, ['Cache-Control' => 'no-store']);
    }
}
