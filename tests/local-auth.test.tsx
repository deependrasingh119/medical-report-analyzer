import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "../components/app-shell";
import { LocalAuthProvider } from "../components/auth-provider";

const user = {
  id: "local-user-1",
  email: "demo.user@example.test",
  display_name: "Demo User",
};

function response(data: unknown, status: number) {
  return new Response(status === 204 ? null : JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("local demo authentication", () => {
  it("uses IPv4 loopback for the local account API", async () => {
    vi.stubEnv("NEXT_PUBLIC_CARELENS_API_URL", "http://localhost:8765");
    const fetchMock = vi.fn().mockResolvedValue(
      response({ detail: "Sign in to continue." }, 401),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      render(
        <LocalAuthProvider>
          <h1>Workspace</h1>
        </LocalAuthProvider>,
      );

      await screen.findByRole("heading", { name: "Welcome back" });
      expect(fetchMock).toHaveBeenCalledWith(
        "http://127.0.0.1:8765/api/v1/auth/me",
        expect.objectContaining({ credentials: "include" }),
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("gates the app, opens the account dashboard, and signs out", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/me")) {
        return response({ detail: "Sign in to continue." }, 401);
      }
      if (url.endsWith("/login")) return response(user, 200);
      if (url.endsWith("/logout")) return response(null, 204);
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const userActions = userEvent.setup();

    render(
      <LocalAuthProvider>
        <AppShell activeView="overview">
          <h1>Overview workspace</h1>
        </AppShell>
      </LocalAuthProvider>,
    );

    await screen.findByRole("heading", { name: "Welcome back" });
    expect(screen.queryByRole("heading", { name: "Overview workspace" })).toBeNull();
    await userActions.type(
      screen.getByLabelText("Email"),
      user.email,
    );
    await userActions.type(
      screen.getByLabelText("Password"),
      "not-a-real-password-123",
    );
    await userActions.click(screen.getByRole("button", { name: "Sign in" }));

    await screen.findByRole("heading", { name: "Overview workspace" });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/login"),
      expect.objectContaining({ credentials: "include" }),
    );

    await userActions.click(
      screen.getByRole("button", {
        name: `Open account dashboard for ${user.email}`,
      }),
    );
    expect(
      screen.getByRole("dialog", { name: "Your dashboard" }),
    ).toBeInTheDocument();
    expect(screen.getByText("@demo.user")).toBeInTheDocument();
    expect(
      screen.getByText("42 Example Street, Demo City (fictional)"),
    ).toBeInTheDocument();

    await userActions.click(
      screen.getByRole("button", { name: "Close account dashboard" }),
    );
    expect(
      screen.queryByRole("dialog", { name: "Your dashboard" }),
    ).not.toBeInTheDocument();
    await userActions.click(
      screen.getByRole("button", {
        name: `Open account dashboard for ${user.email}`,
      }),
    );
    await userActions.click(
      screen.getByRole("button", { name: "History" }),
    );
    expect(screen.getByText("No saved reports")).toBeInTheDocument();
    expect(
      screen.getByText(/Upload history is not stored/),
    ).toBeInTheDocument();

    await userActions.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/logout"),
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("shows a clear error when the local authentication API is unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn()
        .mockResolvedValueOnce(
          response({ detail: "Sign in to continue." }, 401),
        )
        .mockRejectedValueOnce(new TypeError("fetch failed")),
    );

    render(
      <LocalAuthProvider>
        <AppShell activeView="overview">
          <h1>Overview workspace</h1>
        </AppShell>
      </LocalAuthProvider>,
    );
    await screen.findByRole("heading", { name: "Welcome back" });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: user.email },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "not-a-real-password-123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByText(/local account service is unavailable/i),
    ).toBeInTheDocument();
  });

  it("creates a local demo account from the registration screen", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/me")) {
        return response({ detail: "Sign in to continue." }, 401);
      }
      if (url.endsWith("/register")) return response(user, 201);
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const userActions = userEvent.setup();

    render(
      <LocalAuthProvider>
        <AppShell activeView="overview">
          <h1>Overview workspace</h1>
        </AppShell>
      </LocalAuthProvider>,
    );

    await screen.findByRole("heading", { name: "Welcome back" });
    await userActions.click(
      screen.getByRole("button", { name: "Create an account" }),
    );
    await userActions.type(
      screen.getByLabelText("Email"),
      user.email,
    );
    await userActions.type(
      screen.getByLabelText("Password"),
      "not-a-real-password-123",
    );
    await userActions.click(
      screen.getByRole("button", { name: "Create account" }),
    );

    await screen.findByRole("heading", { name: "Overview workspace" });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/register"),
      expect.objectContaining({ credentials: "include" }),
    );
  });
});
