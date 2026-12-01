"use client";

import React from "react";
import { HeroUIProvider } from "@heroui/react";
import { AuthProvider } from "@/lib/authContext";
import { WhatsappCaptureModal } from "@/components/WhatsappCaptureModal";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <HeroUIProvider>
      <AuthProvider>
        {children}
        <WhatsappCaptureModal />
      </AuthProvider>
    </HeroUIProvider>
  );
}

