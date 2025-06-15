
import { Send, Pencil } from "lucide-react";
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
  const currentTicketPrice = ticketOptions.find(t => t.label === form.ticketType)?.price ?? 115;

  return (
    <section className="bg-[#2a2a2a] rounded-lg p-6 mb-6">
      <h3 className="text-white text-lg font-medium mb-6">
        Send Individual Cash Ticket
      </h3>
      <form
        className="space-y-4"
        autoComplete="off"
        onSubmit={e => e.preventDefault()}
      >
        {/* First and Last Name Row */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-gray-400 text-sm mb-2 block">First Name</label>
            <input
              className="w-full bg-[#1a1a1a] text-white border border-gray-600 rounded-md px-3 py-2 focus:outline-none focus:border-cyan-400"
              value={form.firstName}
              onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="text-gray-400 text-sm mb-2 block">Last Name</label>
            <input
              className="w-full bg-[#1a1a1a] text-white border border-gray-600 rounded-md px-3 py-2 focus:outline-none focus:border-cyan-400"
              value={form.lastName}
              onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))}
              required
            />
          </div>
        </div>

        {/* Email Address */}
        <div>
          <label className="text-gray-400 text-sm mb-2 block">Email Address</label>
          <input
            className="w-full bg-[#1a1a1a] text-white border border-gray-600 rounded-md px-3 py-2 focus:outline-none focus:border-cyan-400"
            type="email"
            value={form.email}
            onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
            required
          />
        </div>

        {/* Select Ticket */}
        <div>
          <label className="text-gray-400 text-sm mb-2 block">Select Ticket</label>
          <select
            className="w-full bg-[#1a1a1a] text-white border border-gray-600 rounded-md px-3 py-2 focus:outline-none focus:border-cyan-400"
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

        {/* Pricing and Send Button */}
        <div className="flex items-center justify-between pt-4">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <span className="text-gray-400 text-sm">Ticket Price</span>
              <span className="text-yellow-400 font-bold">${currentTicketPrice}.00</span>
              <button className="text-gray-400 hover:text-white">
                <Pencil size={14} />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-gray-400 text-sm">Service Fee</span>
              <span className="text-pink-400 font-bold">${serviceFee}.00</span>
            </div>
          </div>
          <button
            type="submit"
            className="flex items-center gap-2 bg-cyan-400 hover:bg-cyan-300 text-black px-6 py-2 rounded-md font-medium transition"
          >
            <Send size={16} />
            Send Ticket
          </button>
        </div>
      </form>
    </section>
  );
}
