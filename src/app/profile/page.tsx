"use client";

import React, { useEffect, useState } from "react";
import {
  User,
  Camera,
  ShieldCheck,
  KeyRound,
  Smartphone,
  QrCode,
  CheckCircle2,
  AlertCircle,
  Lock,
  History,
  LogOut,
  Save,
} from "lucide-react";

interface ProfileData {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string;
  maskedPhone: string;
  isOfficialBound: boolean;
  twoFactorEnabled: boolean;
  hasTotpPaired: boolean;
  avatarUrl: string | null;
  createdAt: string;
}

interface SecurityLogRow {
  id: string;
  action: string;
  entityType: string;
  newValues: string | null;
  createdAt: string;
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [logs, setLogs] = useState<SecurityLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [qrData, setQrData] = useState<{ qrDataUrl: string; manualKey: string } | null>(null);
  const [loadingQr, setLoadingQr] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const loadProfile = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/auth/profile", { cache: "no-store" });
      const data = await res.json();
      if (data.success && data.profile) {
        setProfile(data.profile);
        setName(data.profile.name || "");
        setPhone(data.profile.phone || "");
        setLogs(data.recentLogs || []);
      } else {
        setErrorMsg(data.error || "Failed to load profile.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Network error loading profile.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setSuccessMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone }),
      });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg("Profile details updated.");
        await loadProfile();
      } else {
        setErrorMsg(data.error || "Failed to update profile.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Network error.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarUpload = async (file: File) => {
    setUploadingAvatar(true);
    setSuccessMsg("");
    setErrorMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/auth/profile", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (data.success && data.avatarUrl) {
        setProfile((prev) => (prev ? { ...prev, avatarUrl: data.avatarUrl } : prev));
        setSuccessMsg("Profile picture updated. Refreshing header...");
        setTimeout(() => window.location.reload(), 600);
      } else {
        setErrorMsg(data.error || "Failed to upload profile picture.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Upload failed.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg("");
    setErrorMsg("");
    if (newPassword !== confirmPassword) {
      setErrorMsg("New passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_password",
          currentPassword,
          newPassword,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg(data.message || "Password changed successfully.");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        loadProfile();
      } else {
        setErrorMsg(data.error || "Failed to change password.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Network error.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLoadQr = async () => {
    setLoadingQr(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/auth/2fa-setup", { cache: "no-store" });
      const data = await res.json();
      if (data.success && data.qrDataUrl) {
        setQrData({ qrDataUrl: data.qrDataUrl, manualKey: data.manualKey });
      } else {
        setErrorMsg(data.error || "Failed to load Zoho OneAuth QR.");
      }
    } finally {
      setLoadingQr(false);
    }
  };

  const handleRevokeTrustedDevices = async () => {
    setRevoking(true);
    setSuccessMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/auth/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke_trusted_devices" }),
      });
      const data = await res.json();
      if (data.success) {
        setQrData(null);
        setSuccessMsg(data.message || "Trusted devices revoked.");
        loadProfile();
      } else {
        setErrorMsg(data.error || "Failed to revoke trusted devices.");
      }
    } finally {
      setRevoking(false);
    }
  };

  const initials = (profile?.name || "SR")
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Hero Profile Header */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-6 shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="relative group">
            <div className="w-20 h-20 rounded-2xl bg-indigo-600/90 border-2 border-white/25 overflow-hidden flex items-center justify-center text-2xl font-black shadow-md">
              {profile?.avatarUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={profile.avatarUrl} alt={profile.name} className="w-full h-full object-cover" />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            <label
              className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-white text-indigo-700 shadow-md flex items-center justify-center cursor-pointer hover:bg-indigo-50 transition"
              title="Upload Profile Picture"
            >
              <Camera size={15} />
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                className="hidden"
                disabled={uploadingAvatar}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleAvatarUpload(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-extrabold tracking-tight">{profile?.name || "Loading..."}</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold">
                {profile?.role?.replace(/_/g, " ") || "User"}
              </span>
            </div>
            <p className="text-xs text-slate-300 font-mono mt-0.5">{profile?.email}</p>
            <p className="text-[11px] text-indigo-200 mt-1 flex items-center gap-1.5">
              <Smartphone size={12} />
              <span>Bound 2FA Mobile: {profile?.maskedPhone || "Not set"}</span>
            </p>
          </div>
        </div>

        <label className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold cursor-pointer flex items-center gap-2 transition">
          <Camera size={14} />
          <span>{uploadingAvatar ? "Uploading..." : "Change Profile Photo"}</span>
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.webp"
            className="hidden"
            disabled={uploadingAvatar}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleAvatarUpload(f);
              e.target.value = "";
            }}
          />
        </label>
      </div>

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle size={16} className="text-red-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-sm text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border border-border">
          Loading your profile settings...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Card 1: Personal Account Settings */}
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-xs"
          >
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <User size={17} className="text-indigo-600" />
              <h2 className="text-sm font-extrabold text-foreground">Personal Details</h2>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-muted-foreground mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm font-semibold focus:outline-hidden focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block font-bold text-muted-foreground mb-1">Official Email Address</label>
                <input
                  type="email"
                  disabled
                  value={profile?.email || ""}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-muted/50 text-sm font-mono text-muted-foreground cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block font-bold text-muted-foreground mb-1">
                  Registered Mobile Number {profile?.isOfficialBound && "(Account-Locked)"}
                </label>
                <input
                  type="tel"
                  disabled={profile?.isOfficialBound}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 9XXXXXXXXX"
                  className={`w-full px-3 py-2 rounded-xl border border-border text-sm font-mono ${
                    profile?.isOfficialBound
                      ? "bg-muted/50 text-muted-foreground cursor-not-allowed"
                      : "bg-background text-foreground"
                  }`}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save size={14} />
              <span>{savingProfile ? "Saving..." : "Save Profile"}</span>
            </button>
          </form>

          {/* Card 2: Change Password */}
          <form
            onSubmit={handleChangePassword}
            className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-xs"
          >
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <Lock size={17} className="text-indigo-600" />
              <h2 className="text-sm font-extrabold text-foreground">Password &amp; Credentials</h2>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-muted-foreground mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm focus:outline-hidden focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block font-bold text-muted-foreground mb-1">
                  New Password (min 8 chars, letters + number/symbol)
                </label>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm focus:outline-hidden focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block font-bold text-muted-foreground mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm focus:outline-hidden focus:border-indigo-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <KeyRound size={14} />
              <span>{savingPassword ? "Updating..." : "Update Password"}</span>
            </button>
          </form>

          {/* Card 3: Zoho OneAuth 2FA & Trusted Device */}
          <div className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-emerald-600" />
                <h2 className="text-sm font-extrabold text-foreground">2FA &amp; Zoho OneAuth</h2>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-bold">
                Active • One-Time Verified
              </span>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Your account is bound to <strong className="font-mono text-foreground">{profile?.maskedPhone}</strong>. Once you scan Zoho OneAuth and verify the 6-digit code on your first login, future logins will not ask for the code again unless you click Revoke Trusted Devices.
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLoadQr}
                disabled={loadingQr}
                className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <QrCode size={14} />
                <span>{loadingQr ? "Loading QR..." : qrData ? "Refresh QR Code" : "View Zoho OneAuth QR"}</span>
              </button>
              <button
                type="button"
                onClick={handleRevokeTrustedDevices}
                disabled={revoking}
                className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut size={14} />
                <span>{revoking ? "Revoking..." : "Revoke Trusted Devices"}</span>
              </button>
            </div>

            {qrData && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-border text-center space-y-2">
                <div className="flex justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qrData.qrDataUrl} alt="Zoho OneAuth QR" className="w-40 h-40 rounded-lg bg-white p-1.5" />
                </div>
                <div className="text-[10.5px] font-mono text-muted-foreground break-all select-all">
                  Key: {qrData.manualKey}
                </div>
              </div>
            )}
          </div>

          {/* Card 4: Security & Login Activity */}
          <div className="rounded-2xl border border-border bg-card p-5 space-y-3 shadow-xs">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <History size={17} className="text-indigo-600" />
              <h2 className="text-sm font-extrabold text-foreground">Recent Security Activity</h2>
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-border text-xs">
              {logs.length === 0 ? (
                <div className="py-8 text-center text-muted-foreground">No recent security events.</div>
              ) : (
                logs.map((log) => (
                  <div key={log.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-foreground">{log.action.replace(/_/g, " ")}</div>
                      <div className="text-[10.5px] text-muted-foreground font-mono">
                        {new Date(log.createdAt).toLocaleString("en-IN")}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-muted text-[10px] font-semibold text-muted-foreground">
                      {log.entityType}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
