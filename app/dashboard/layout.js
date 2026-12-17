"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { isStaffAccount, signOutStaff } from "@/lib/currentStaff";
import { primaryButtonClass } from "@/app/components/staff/staffStyles";
import Sidebar from "@/app/components/staff/Sidebar";
import Navbar from "@/app/components/staff/Navbar";

export default function DashboardLayout({ children }) {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [isNotStaff, setIsNotStaff] = useState(false);
  // Phone-only slide-in menu. Lives here because both the Navbar (opens it)
  // and the Sidebar (is it) need it.
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    const checkSession = async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.push("/login");
        return;
      }
      setIsNotStaff(!(await isStaffAccount()));
      setChecking(false);
    };
    checkSession();

    // Signing out in another tab, or the session expiring, would otherwise
    // leave this page up with every load failing.
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        router.push("/login");
      }
    });
    return () => authListener.subscription.unsubscribe();
  }, []);

  if (checking) {
    return <div>Loading...</div>;
  }

  if (isNotStaff) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-4 text-center">
        <h1 className="text-2xl font-bold">This account isn&apos;t set up as clinic staff</h1>
        <p className="max-w-md text-gray-600">
          Ask the clinic to add you, or log out and sign in with a staff account.
        </p>
        {/* Signing out sends the page to /login (the listener above). */}
        <button type="button" onClick={signOutStaff} className={primaryButtonClass}>
          Log out
        </button>
      </div>
    );
  }

  return (
    // h-dvh follows the phone's visible height as the browser bar hides/shows.
    <div className="flex h-dvh overflow-hidden">
      <Sidebar
        mobileOpen={mobileNavOpen}
        onMobileClose={() => setMobileNavOpen(false)}
      />
      {/* min-w-0 lets wide tables scroll inside instead of stretching the page */}
      <div className="flex flex-1 flex-col overflow-hidden min-w-0">
        <Navbar onOpenMenu={() => setMobileNavOpen(true)} />
        <div className="overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}
