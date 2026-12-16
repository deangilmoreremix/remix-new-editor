import { SsoRequired } from "@/components/auth/SsoRequired";

/** Host layer (see host/README.md): there is no login, SmartAgentSDR opens from SmartVideo. */
export default function Page() {
  return <SsoRequired />;
}
