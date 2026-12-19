"use client";

export function AuthLink() {
  function handleLogin() {
    window.location.href = "/login";
  }

  return (
    <span className="text-xs text-neutral-500">
      {" "}
      <button onClick={handleLogin} className="underline underline-offset-2">
        login
      </button>{" "}
    </span>
  );
}
