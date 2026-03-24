"use client";

import { useEffect, useState } from "react";
import AdminNav from "../../../components/AdminNav";
import Button from "../../../components/ui/Button";
import Input from "../../../components/ui/Input";
import Select from "../../../components/ui/Select";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/Card";
import { Table, TBody, TD, TH, THead, TR } from "../../../components/ui/Table";
import { apiRequestAuth } from "../../../services/api";
import { useAuthGuard } from "../../../services/useAuthGuard";
import { FLAT_TYPE_OPTIONS } from "../../../constants/flatTypes";

const DEFAULT_RESIDENT_PASSWORD = "pass123";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_REGEX = /^[A-Za-z ]+$/;

const emptyForm = {
  id: null,
  flat_number: "",
  flat_type: "",
  user_id: ""
};

export default function AdminFlats() {
  useAuthGuard("admin");
  const [flats, setFlats] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [residents, setResidents] = useState([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState("flat_number");
  const pageSize = 10;

  async function loadFlats() {
    try {
      const data = await apiRequestAuth("/api/admin/flats");
      setFlats(data);
    } catch (err) {
      if (err.status === 401 || err.status === 403) return;
      setError("Failed to load flats");
    }
  }

  useEffect(() => {
    loadFlats();
    loadResidents();
  }, []);

  async function loadResidents() {
    try {
      const data = await apiRequestAuth("/api/admin/users?role=resident");
      setResidents(data);
    } catch (err) {
      if (err.status === 401 || err.status === 403) return;
    }
  }

  function onChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function onSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      if (form.id) {
        await apiRequestAuth(`/api/admin/flats/${form.id}`, {
          method: "PUT",
          body: JSON.stringify(form)
        });
      } else {
        await apiRequestAuth("/api/admin/flats", {
          method: "POST",
          body: JSON.stringify(form)
        });
      }
      setForm(emptyForm);
      setShowModal(false);
      await loadResidents();
      await loadFlats();
    } catch (err) {
      setError(err?.message || "Save failed");
    } finally {
      setLoading(false);
    }
  }

  function onEdit(flat) {
    setForm({
      id: flat.id,
      flat_number: flat.flat_number || "",
      flat_type: flat.flat_type || "",
      user_id: flat.user_id || ""
    });
    setShowModal(true);
  }

  async function onDelete(id) {
    if (!confirm("Deactivate this flat? Existing payments and bills will remain in history, and the flat number can be reused for a new active flat later.")) return;
    try {
      await apiRequestAuth(`/api/admin/flats/${id}`, { method: "DELETE" });
      await loadResidents();
      await loadFlats();
    } catch (err) {
      setError(err?.message || "Delete failed");
    }
  }

  const [residentForm, setResidentForm] = useState({
    name: "",
    email: "",
    phone: ""
  });
  const [residentMsg, setResidentMsg] = useState("");

  function onResidentChange(e) {
    const { name, value } = e.target;

    if (name === "phone") {
      setResidentForm({ ...residentForm, phone: value.replace(/\D/g, "").slice(0, 10) });
      return;
    }

    setResidentForm({ ...residentForm, [name]: value });
  }

  async function createResident(e) {
    e.preventDefault();
    setResidentMsg("");

    const trimmedName = residentForm.name.trim().replace(/\s+/g, " ");
    const normalizedEmail = residentForm.email.trim().toLowerCase();
    const normalizedPhone = residentForm.phone.replace(/\D/g, "").slice(0, 10);

    if (!NAME_REGEX.test(trimmedName)) {
      setResidentMsg("Name must contain letters only");
      return;
    }

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setResidentMsg("Enter a valid email address");
      return;
    }

    if (normalizedPhone.length !== 10) {
      setResidentMsg("Phone must be exactly 10 digits");
      return;
    }

    try {
      await apiRequestAuth("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({
          name: trimmedName,
          email: normalizedEmail,
          phone: normalizedPhone,
          password: DEFAULT_RESIDENT_PASSWORD
        })
      });
      setResidentMsg(`Resident created. Default password: ${DEFAULT_RESIDENT_PASSWORD}`);
      setResidentForm({ name: "", email: "", phone: "" });
      await loadResidents();
    } catch (err) {
      setResidentMsg(err?.message || "Failed to create resident");
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <AdminNav />
      <h1 className="text-2xl font-semibold">Flats</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Manage flat assignments, resident linking, and new resident creation from one place.
      </p>

      <Button
        className="mt-6"
        onClick={() => {
          setForm(emptyForm);
          setError("");
          setShowModal(true);
        }}
      >
        Add Flat
      </Button>

      {showModal ? (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xl rounded-[1.5rem] border border-white/60 bg-white p-5 shadow-2xl">
            <h2 className="mb-3 text-lg font-semibold">{form.id ? "Edit Flat" : "Add Flat"}</h2>
            <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
              <Input name="flat_number" placeholder="Flat Number" value={form.flat_number} onChange={onChange} />
              <Select name="flat_type" value={form.flat_type} onChange={onChange}>
                <option value="">Select Flat Type</option>
                {FLAT_TYPE_OPTIONS.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </Select>
              <Select name="user_id" value={form.user_id || ""} onChange={onChange}>
                <option value="">Assign Resident (optional)</option>
                {residents
                  .filter((r) => !r.flat_id || String(r.flat_id) === String(form.id))
                  .map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.email})</option>
                  ))}
              </Select>
              <p className="sm:col-span-2 text-xs text-neutral-500">
                You can add the flat first and assign a resident later. Duplicate flat numbers are blocked.
              </p>
              <div className="sm:col-span-2 flex gap-2 justify-end">
                <Button type="button" variant="outline" onClick={() => { setShowModal(false); setForm(emptyForm); }}>Cancel</Button>
                <Button type="submit" disabled={loading}>
                  {form.id ? "Update Flat" : "Add Flat"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
      {error ? <p className="text-red-600 text-sm mt-2">{error}</p> : null}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Input className="w-full sm:max-w-xs" placeholder="Search flat or owner" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
        <Select className="w-full sm:max-w-xs" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
          <option value="flat_number">Sort by Flat</option>
          <option value="owner_name">Sort by Owner</option>
        </Select>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Flat Directory</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead>
            <tr>
              <TH>Flat</TH>
              <TH>Owner</TH>
              <TH>Email</TH>
              <TH>Phone</TH>
              <TH>Type</TH>
              <TH>Assigned Resident</TH>
              <TH>Actions</TH>
            </tr>
            </THead>
            <TBody>
            {flats
              .filter((f) => {
                const q = query.toLowerCase();
                return !q || String(f.flat_number || "").toLowerCase().includes(q) || String(f.owner_name || f.user_name || "").toLowerCase().includes(q);
              })
              .sort((a, b) => {
                const av = String(a[sortBy] || "").toLowerCase();
                const bv = String(b[sortBy] || "").toLowerCase();
                return av.localeCompare(bv);
              })
              .slice((page - 1) * pageSize, page * pageSize)
              .map((f) => (
              <TR key={f.id}>
                <TD>{f.flat_number}</TD>
                <TD>{f.owner_name || f.user_name || "-"}</TD>
                <TD>{f.email || f.user_email || "-"}</TD>
                <TD>{f.phone || "-"}</TD>
                <TD>{f.flat_type}</TD>
                <TD>{f.user_name || "-"}</TD>
                <TD className="space-x-3">
                  <button className="text-blue-700" onClick={() => onEdit(f)}>Edit</button>
                  <button className="text-red-600" onClick={() => onDelete(f.id)}>Deactivate</button>
                </TD>
              </TR>
            ))}
            {flats.length === 0 ? (
              <TR><TD className="text-neutral-500" colSpan={7}>No flats found</TD></TR>
            ) : null}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Prev</Button>
        <Button size="sm" variant="outline" disabled={page * pageSize >= flats.length} onClick={() => setPage(page + 1)}>Next</Button>
      </div>

      <Card className="mt-10">
        <CardHeader>
          <CardTitle>Create Resident User</CardTitle>
        </CardHeader>
        <CardContent>
        <form onSubmit={createResident} className="mt-4 grid gap-3 sm:grid-cols-2">
          <Input name="name" placeholder="Name" value={residentForm.name} onChange={onResidentChange} />
          <Input name="email" type="email" placeholder="Email" value={residentForm.email} onChange={onResidentChange} />
          <Input name="phone" inputMode="numeric" maxLength={10} placeholder="Phone" value={residentForm.phone} onChange={onResidentChange} />
          <div className="sm:col-span-2 text-sm text-neutral-600">
            Default password: <span className="font-mono">{DEFAULT_RESIDENT_PASSWORD}</span>
          </div>
          <Button className="sm:col-span-2 sm:w-fit" variant="success" type="submit">Create Resident</Button>
        </form>
        {residentMsg ? <p className="text-sm mt-2">{residentMsg}</p> : null}
        </CardContent>
      </Card>
    </main>
  );
}
