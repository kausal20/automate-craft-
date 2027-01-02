import HeroSection from "@/components/HeroSection";
import ProductProofSection from "@/components/home/ProductProofSection";
import AgentTeamsSection from "@/components/home/AgentTeamsSection";
import AgentTemplatesSection from "@/components/home/AgentTemplatesSection";
import LiveAgentDemoSection from "@/components/home/LiveAgentDemoSection";
import { getCurrentUser } from "@/lib/auth";
import { isOpenAccessMode } from "@/lib/env";
import { isGuestUser } from "@/lib/guest-access";
import Navbar from "@/components/Navbar";
import { redirect } from "next/navigation";

/**
 * Homepage
 */
export default async function Home() {
  const user = await getCurrentUser();
  const authenticatedUser = user && !isGuestUser(user) ? user : null;

  const content = (
    <>
      <HeroSection
        user={authenticatedUser}
        allowAnonymousSubmit={isOpenAccessMode()}
      />
      <LiveAgentDemoSection />
      <AgentTeamsSection />
      <AgentTemplatesSection />
      <ProductProofSection />
    </>
  );

  if (authenticatedUser) {
    redirect("/dashboard");
  }

  return (
    <div className="relative min-h-screen">
      <Navbar />
      {content}
    </div>
  );
}
