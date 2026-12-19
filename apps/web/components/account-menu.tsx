"use client";

import { useState } from "react";

export function AccountMenu() {
  const [menuOpen, setMenuOpen] = useState(false);

  if (menuOpen) {
    return <div>Menu open</div>;
  }

  return (
    <button
      onClick={() => setMenuOpen(true)}
      className="text-xs text-neutral-500 underline underline-offset-2"
    >
      login / register
    </button>
  );
}
