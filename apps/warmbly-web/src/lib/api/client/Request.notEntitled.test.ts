import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// SmartVideo paid access ending mid-session: the host studio shows its upgrade screen, and that is the only popup.
vi.mock("@/lib/information", async (orig) => ({ ...(await orig<object>()), HOST_SESSION: true }));
vi.mock("./Client", () => ({ default: { request: vi.fn() } }));
vi.mock("@/lib/helper/getToken", () => ({ default: vi.fn() }));
vi.mock("@/lib/hostSessionAccess", async (orig) => ({
    ...(await orig<object>()),
    tellHostNotEntitled: vi.fn(),
}));

import Client from "./Client";
import Request from "./Request";
import getToken from "@/lib/helper/getToken";
import { tellHostNotEntitled } from "@/lib/hostSessionAccess";

const notEntitled = () => ({ error: "Forbidden", message: "SmartWarmupAI is included with SmartVideo full access.", status: 403, code: "not_entitled" });

describe("a not_entitled refusal on the host session", () => {
    const denied = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getToken).mockReturnValue({
            access_token: "t",
            access_token_expires_at: new Date(Date.now() + 60_000),
            refresh_token: "r",
            refresh_token_expires_at: new Date(Date.now() + 120_000),
        });
        vi.mocked(Client.request).mockRejectedValue(notEntitled());
        window.addEventListener("permission-denied", denied);
    });

    afterEach(() => window.removeEventListener("permission-denied", denied));

    it("tells the host and does not also raise the permission-denied popup", async () => {
        vi.mocked(tellHostNotEntitled).mockReturnValue(true);
        await expect(Request({ method: "POST", url: "/campaigns", authorization: true })).rejects.toMatchObject({ code: "not_entitled" });
        expect(tellHostNotEntitled).toHaveBeenCalledTimes(1);
        expect(denied).not.toHaveBeenCalled();
    });

    it("falls back to the permission-denied popup when there is no host to tell", async () => {
        vi.mocked(tellHostNotEntitled).mockReturnValue(false);
        await expect(Request({ method: "POST", url: "/campaigns", authorization: true })).rejects.toMatchObject({ code: "not_entitled" });
        expect(denied).toHaveBeenCalledTimes(1);
    });
});
