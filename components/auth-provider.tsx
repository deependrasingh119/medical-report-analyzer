"use client";

import {
  type FormEvent,
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

export type AuthUser = {
  id: string;
  email: string;
  display_name: string;
};

type AuthContextValue = {
  user: AuthUser | null;
  isLoading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => Promise<boolean>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

class AuthRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "AuthRequestError";
  }
}

function authApiBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_CARELENS_API_URL || "http://127.0.0.1:8765";
  const url = new URL(configured);
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
    url.hostname = window.location.hostname;
  }
  return url.toString().replace(/\/$/, "");
}

async function requestAuth<T>(
  path: string,
  init?: RequestInit,
): Promise<{ status: number; data: T | null }> {
  let response: Response;
  try {
    response = await fetch(`${authApiBaseUrl()}/api/v1/auth${path}`, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
  } catch {
    throw new AuthRequestError(
      "The local account service is unavailable. Start the CareLens FastAPI server and try again.",
    );
  }

  if (response.status === 204) {
    return { status: response.status, data: null };
  }

  let data: T | { detail?: string };
  try {
    data = (await response.json()) as T | { detail?: string };
  } catch {
    throw new AuthRequestError(
      "The local account service returned an unreadable response.",
      response.status,
    );
  }

  if (!response.ok) {
    const detail =
      typeof data === "object" && data !== null && "detail" in data
        ? data.detail
        : undefined;
    throw new AuthRequestError(
      typeof detail === "string" ? detail : "The account request failed.",
      response.status,
    );
  }

  return { status: response.status, data: data as T };
}

function LoginScreen({
  error,
  onLogin,
  onRegister,
}: {
  error: string | null;
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (email: string, password: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      await (mode === "login"
        ? onLogin(email, password)
        : onRegister(email, password));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <span className="auth-brand-mark" aria-hidden="true">+</span>
        <p className="eyebrow">CARELENS LOCAL DEMO</p>
        <h1 id="auth-title">
          {mode === "login" ? "Welcome back" : "Create a demo account"}
        </h1>
        <p className="auth-intro">
          This account is stored only on this computer. Use a demo password;
          never enter a password you use elsewhere.
        </p>
        <form className="auth-form" onSubmit={handleSubmit}>
          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            autoComplete="email"
            autoCapitalize="none"
            type="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            type="password"
            required
            minLength={12}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <p className="auth-password-hint">Use at least 12 characters.</p>
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <button className="auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>
        <p className="auth-mode-switch">
          {mode === "login" ? "New to this demo?" : "Already have an account?"}{" "}
          <button
            type="button"
            onClick={() => setMode(mode === "login" ? "register" : "login")}
          >
            {mode === "login" ? "Create an account" : "Sign in"}
          </button>
        </p>
        <p className="auth-safety-note">
          Local demonstration only. Do not enter real health information.
        </p>
      </section>
    </main>
  );
}

export function LocalAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    requestAuth<AuthUser>("/me", { method: "GET" })
      .then(({ data }) => {
        if (active) setUser(data);
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        if (
          requestError instanceof AuthRequestError &&
          requestError.status === 401
        ) {
          setUser(null);
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to check the local account session.",
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function authenticate(
    action: "login" | "register",
    email: string,
    password: string,
  ) {
    setError(null);
    try {
      const { data } = await requestAuth<AuthUser>(`/${action}`, {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      if (!data) {
        throw new AuthRequestError("The account service returned no user.");
      }
      setUser(data);
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to complete the local account request.",
      );
    }
  }

  async function logout(): Promise<boolean> {
    setError(null);
    try {
      await requestAuth<null>("/logout", { method: "POST" });
      setUser(null);
      return true;
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to sign out of the local account.",
      );
      return false;
    }
  }

  const value: AuthContextValue = {
    user,
    isLoading,
    error,
    login: (email, password) => authenticate("login", email, password),
    register: (email, password) => authenticate("register", email, password),
    logout,
  };

  if (isLoading) {
    return (
      <main className="auth-loading" role="status">
        Checking local demo account…
      </main>
    );
  }

  if (!user) {
    return (
      <AuthContext.Provider value={value}>
        <LoginScreen
          error={error}
          onLogin={value.login}
          onRegister={value.register}
        />
      </AuthContext.Provider>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

export function useAuth(): AuthContextValue {
  const auth = useOptionalAuth();
  if (!auth) {
    throw new Error("useAuth must be used within LocalAuthProvider.");
  }
  return auth;
}
