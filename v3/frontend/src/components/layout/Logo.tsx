import React from "react";

export const Logo = ({ className = "w-8 h-8" }: { className?: string }) => {
    return (
        <img
            src="/ciphera-logo.png"
            alt="Ciphera"
            className={`${className} object-contain select-none`}
        />
    );
};
