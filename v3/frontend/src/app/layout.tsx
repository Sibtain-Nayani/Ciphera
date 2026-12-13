import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ClientLayout } from "@/components/layout/ClientLayout";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
    title: {
        default: "Ciphera | Context-Aware PDF Redaction & Zero-Trust Verification",
        template: "%s | Ciphera",
    },
    icons: {
        icon: "/ciphera-logo.png",
        shortcut: "/ciphera-logo.png",
        apple: "/ciphera-logo.png",
    },
    description:
        "Context-aware document redaction with PDF content-stream excision, four-layer verification, and fail-closed review for DPDP Act 2023 and GDPR compliance.",
    openGraph: {
        title: "Ciphera | Context-Aware PDF Redaction",
        description: "Context-aware document sanitization with physical PDF stream excision.",
        images: [{ url: "/ciphera-logo.png", width: 512, height: 512 }],
        type: "website",
    },
    twitter: {
        card: "summary_large_image",
        title: "Ciphera | Context-Aware PDF Redaction",
        description: "Context-aware document sanitization with physical PDF stream excision.",
        images: ["/ciphera-logo.png"],
    },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en">
            <body
                className={`${geistSans.variable} ${geistMono.variable} antialiased text-[#F8FAFC]`}
                style={{
                    background: "linear-gradient(180deg, #192233 0%, #131A26 100%)",
                    minHeight: "100vh",
                }}
            >
                <ClientLayout>{children}</ClientLayout>
            </body>
        </html>
    );
}
