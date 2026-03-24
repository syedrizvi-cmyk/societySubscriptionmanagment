import AdminNav from "../AdminNav";
import UserNav from "../UserNav";

export default function MainLayout({ children, admin = false }) {
  const Nav = admin ? AdminNav : UserNav;
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-emerald-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Nav />
        <main className="animate-fadeIn">
          {children}
        </main>
      </div>
    </div>
  );
}
