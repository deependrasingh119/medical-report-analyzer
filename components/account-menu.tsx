"use client";

import { useEffect, useRef, useState } from "react";
import { Mail, X } from "lucide-react";
import { useOptionalAuth } from "./auth-provider";

type DashboardTab = "overview" | "settings" | "history";

function AccountDashboard({
  activeTab,
  onClose,
  onTabChange,
  closeButtonRef,
}: {
  activeTab: DashboardTab;
  onClose: () => void;
  onTabChange: (tab: DashboardTab) => void;
  closeButtonRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const auth = useOptionalAuth();
  const user = auth?.user;
  if (!user) return null;

  const username = user.email.split("@")[0];
  const tabs: Array<{ id: DashboardTab; label: string }> = [
    { id: "overview", label: "Overview" },
    { id: "settings", label: "Settings" },
    { id: "history", label: "History" },
  ];

  return (
    <dialog
      open
      className="account-dialog"
      aria-labelledby="account-dashboard-title"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="account-dialog-header">
        <div>
          <p className="eyebrow">LOCAL DEMO ACCOUNT</p>
          <h2 id="account-dashboard-title">Your dashboard</h2>
        </div>
        <button
          ref={closeButtonRef}
          className="account-close"
          type="button"
          onClick={onClose}
          aria-label="Close account dashboard"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </div>
      <div className="account-identity">
        <span className="account-avatar" aria-hidden="true">
          {user.display_name.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <strong>{user.display_name}</strong>
          <span>{user.email}</span>
        </div>
      </div>
      <nav className="account-tabs" aria-label="Account dashboard sections">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-current={activeTab === tab.id ? "page" : undefined}
            onClick={() => onTabChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === "overview" && (
        <section className="account-panel" aria-label="Account overview">
          <h3>Profile information</h3>
          <dl className="account-details">
            <div><dt>Name</dt><dd>{user.display_name}</dd></div>
            <div><dt>Username</dt><dd>@{username}</dd></div>
            <div><dt>Email</dt><dd>{user.email}</dd></div>
            <div>
              <dt>Address</dt>
              <dd>42 Example Street, Demo City (fictional)</dd>
            </div>
          </dl>
          <p className="account-notice">
            This local demo account is separate from your medical information.
          </p>
        </section>
      )}

      {activeTab === "settings" && (
        <section className="account-panel" aria-label="Account settings">
          <h3>Settings</h3>
          <div className="account-setting">
            <div>
              <strong>Data handling</strong>
              <p>Reports are processed locally and are not saved.</p>
            </div>
            <span className="setting-status">Local only</span>
          </div>
          <div className="account-setting">
            <div>
              <strong>Notifications</strong>
              <p>Notifications are not enabled in this prototype.</p>
            </div>
            <span className="setting-status">Off</span>
          </div>
        </section>
      )}

      {activeTab === "history" && (
        <section className="account-panel" aria-label="Account history">
          <h3>Recent activity</h3>
          <div className="account-empty-history">
            <strong>No saved reports</strong>
            <p>
              Upload history is not stored. Reports and review decisions
              disappear when you leave the page.
            </p>
          </div>
        </section>
      )}

      {auth?.error && (
        <p className="auth-error account-error" role="alert">{auth.error}</p>
      )}
      <div className="account-dialog-footer">
        <span>CareLens synthetic-data demo</span>
        <button
          type="button"
          className="account-logout"
          onClick={() => void auth?.logout()}
        >
          Sign out
        </button>
      </div>
    </dialog>
  );
}

export function AccountMenu() {
  const auth = useOptionalAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      closeButtonRef.current?.focus();
      wasOpenRef.current = true;
    } else if (wasOpenRef.current) {
      triggerRef.current?.focus();
      wasOpenRef.current = false;
    }
  }, [isOpen]);

  if (!auth?.user) return null;

  return (
    <>
      <button
        ref={triggerRef}
        className="profile-preview account-trigger"
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={`Open account dashboard for ${auth.user.email}`}
      >
        <span className="account-mail-icon" aria-hidden="true">
          <Mail size={17} />
        </span>
        <span className="account-trigger-email">{auth.user.email}</span>
      </button>
      {isOpen && (
        <AccountDashboard
          activeTab={activeTab}
          onClose={() => setIsOpen(false)}
          onTabChange={setActiveTab}
          closeButtonRef={closeButtonRef}
        />
      )}
    </>
  );
}
