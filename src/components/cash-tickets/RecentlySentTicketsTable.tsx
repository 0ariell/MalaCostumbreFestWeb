
import { Eye, Send } from "lucide-react";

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
    <section className="bg-[#2a2a2a] rounded-lg p-6">
      <h3 className="text-white text-lg font-medium mb-4">
        Recently Sent Tickets
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-700">
              <th className="text-left py-3 text-gray-400 font-medium text-sm">Name</th>
              <th className="text-left py-3 text-gray-400 font-medium text-sm">Email</th>
              <th className="text-left py-3 text-gray-400 font-medium text-sm">Ticket Type</th>
              <th className="text-left py-3 text-gray-400 font-medium text-sm">Status</th>
              <th className="text-left py-3 text-gray-400 font-medium text-sm">Date Sent</th>
              <th className="text-left py-3 text-gray-400 font-medium text-sm">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr key={row.email} className="border-b border-gray-800">
                <td className="py-3 text-white text-sm">{row.name}</td>
                <td className="py-3 text-white text-sm">{row.email}</td>
                <td className="py-3 text-white text-sm">{row.ticketType}</td>
                <td className="py-3">
                  <span className="bg-cyan-900 text-cyan-400 px-2 py-1 rounded text-xs">
                    {row.status}
                  </span>
                </td>
                <td className="py-3 text-white text-sm">{row.date}</td>
                <td className="py-3">
                  <div className="flex items-center gap-2">
                    <button className="p-1 hover:bg-gray-700 rounded">
                      <Eye size={16} className="text-gray-400" />
                    </button>
                    <button className="p-1 hover:bg-gray-700 rounded">
                      <Send size={16} className="text-gray-400" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
