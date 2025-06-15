
import { Send } from "lucide-react";
import { useState } from "react";

export function TicketForm() {
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    ticketType: "Standard Ticket",
  });

  // Mock ticket types/prices
  const ticketOptions = [
    { label: "Standard Ticket", price: 115 },
    { label: "Premium Ticket", price: 50 },
    { label: "VIP Ticket", price: 100 },
  ];

  const [serviceFee] = useState(15);

  return (
    <section className="rounded-xl bg-[#232627] shadow-md mb-6 p-7">
      <h3 className="font-semibold text-lg text-white mb-3">
        Send Individual Cash Ticket
      </h3>
      <form
        className="grid grid-cols-2 gap-x-6 gap-y-4"
        autoComplete="off"
        onSubmit={e => e.preventDefault()}
      >
        <div>
          <input
            className="w-full bg-[#181A1B] text-white border border-[#313336] rounded-lg px-4 py-2 mb-2 focus:outline-none focus:border-cyan-400"
            placeholder="First Name"
            value={form.firstName}
            onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))}
            required
          />
        </div>
        <div>
          <input
            className="w-full bg-[#181A1B] text-white border border-[#313336] rounded-lg px-4 py-2 mb-2 focus:outline-none focus:border-cyan-400"
            placeholder="Last Name"
            value={form.lastName}
            onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))}
            required
          />
        </div>
        <div className="col-span-2">
          <input
            className="w-full bg-[#181A1B] text-white border border-[#313336] rounded-lg px-4 py-2 mb-2 focus:outline-none focus:border-cyan-400"
            placeholder="Email Address"
            type="email"
            value={form.email}
            onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
            required
          />
        </div>
        <div className="col-span-2">
          <label className="text-white text-sm font-semibold mb-2 block">Select Ticket</label>
          <select
            className="w-full bg-[#181A1B] text-white border border-[#313336] rounded-lg px-4 py-2 focus:outline-none focus:border-cyan-400"
            value={form.ticketType}
            onChange={e =>
              setForm(f => ({ ...f, ticketType: e.target.value }))
            }
          >
            {ticketOptions.map(opt => (
              <option key={opt.label} value={opt.label}>{opt.label}</option>
            ))}
          </select>
        </div>
        {/* Pricing */}
        <div className="flex gap-5 items-center col-span-2 mt-2 mb-2">
          <span className="bg-[#181A1B] px-3 py-2 rounded-lg font-medium text-white flex items-center gap-2">
            Ticket Price&nbsp;
            <span className="text-yellow-400 font-bold">
              ${ticketOptions.find(t => t.label === form.ticketType)?.price ?? "--"}.00
            </span>
            <button className="ml-2 text-xs opacity-50 hover:opacity-80">
              ✎
            </button>
          </span>
          <span className="bg-[#181A1B] px-3 py-2 rounded-lg font-medium text-white">
            Service Fee&nbsp;
            <span className="text-pink-400 font-bold">${serviceFee}.00</span>
          </span>
          <button
            type="submit"
            className="ml-auto flex items-center gap-2 bg-cyan-400 hover:bg-cyan-300 text-black px-6 py-2 rounded-lg font-bold transition shadow-lg shadow-cyan-800/5"
          >
            <Send size={20} className="inline" />
            Send Ticket
          </button>
        </div>
      </form>
    </section>
  );
}
