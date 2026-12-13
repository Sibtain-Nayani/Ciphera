"use client";

import Link from "next/link";
import { Logo } from "@/components/layout/Logo";

export default function GlobalError({
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    return (
        <div className="min-h-screen bg-[#131A26] text-[#F8FAFC] flex flex-col items-center justify-center px-4 text-center">
            <Logo className="w-12 h-12 mb-6" />
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-red-400 mb-2">
                Application Error
            </p>
            <h1 className="text-2xl font-bold mb-3">Something went wrong</h1>
            <p className="text-sm text-[#F8FAFC]/70 max-w-md mb-6">
                An unexpected error occurred while rendering this view. Your saved documents remain intact.
            </p>
            <div className="flex items-center gap-3">
                <button
                    type="button"
                    onClick={() => reset()}
                    className="px-4 py-2 rounded-lg bg-[#F59E0B] text-[#0F172A] text-sm font-semibold hover:bg-[#FBBF24] transition-colors"
                >
                    Try again
                </button>
                <Link
                    href="/dashboard"
                    className="px-4 py-2 rounded-lg border border-[#F8FAFC]/15 bg-[#1E293D] text-[#F8FAFC] text-sm font-medium hover:bg-[#273040] transition-colors"
                >
                    Return to Dashboard
                </Link>
            </div>
        </div>
    );
}
