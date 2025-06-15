
import { Send, ArrowDown } from "lucide-react";

export function RecentlySentTicketsTable() {
  // Demo/mock data
  const rows = [
    {
      name: "John Smith",
      email: "john@example.com",
      ticketType: "Standard Ticket",
      status: "Sent",
      date: "Today, 10:45 AM",
    },
    {
      name: "Emma Johnson",
      email: "emma@example.com",
      ticketType: "Premium Ticket",
      status: "Sent",
      date: "Yesterday, 3:22 PM",
    },
  ];

  return (
    <section className="rounded-xl bg-[#232627] p-7 shadow-md">
      <h3 className="font-semibold text-lg text-white mb-3">
        Recently Sent Tickets
      </h3>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm text-white">
          <thead>
            <tr className="border-b border-[#313336]">
              <th className="py-2 text-left font-semibold">Name</th>
              <th className="py-2 text-left font-semibold">Email</th>
              <th className="py-2 text-left font-semibold">Ticket Type</th>
              <th className="py-2 text-left font-semibold">Status</th>
              <th className="py-2 text-left font-semibold">Date Sent</th>
              <th className="py-2 text-left font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr
                key={row.email}
                className={idx % 2 === 0 ? "bg-transparent" : "bg-[#232627]"}
              >
                <td className="py-2">{row.name}</td>
                <td className="py-2">{row.email}</td>
                <td className="py-2">{row.ticketType}</td>
                <td className="py-2">
                  <span className="bg-cyan-900 text-cyan-300 px-3 py-1 rounded-full font-semibold text-xs">
                    {row.status}
                  </span>
                </td>
                <td className="py-2 min-w-[120px]">{row.date}</td>
                <td className="py-2 flex gap-2 items-center">
                  <button
                    className="p-2 bg-[#181A1B] rounded-full hover:bg-cyan-800/50 transition"
                    title="Send again"
                  >
                    <Send size={16} />
                  </button>
                  <button
                    className="p-2 bg-[#181A1B] rounded-full hover:bg-cyan-800/50 transition"
                    title="View"
                  >
                    <ArrowDown size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
