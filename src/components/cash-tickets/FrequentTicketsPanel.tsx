
import { Plus } from "lucide-react";

export function FrequentTicketsPanel() {
  const frequent = [
    {
      name: "Standard Ticket",
      price: 25,
      desc: "Basic entry to the event with standard amenities.",
    },
    {
      name: "Premium Ticket",
      price: 50,
      desc: "Enhanced experience with premium seating and additional perks.",
    },
    {
      name: "VIP Ticket",
      price: 100,
      desc: "Full VIP experience with exclusive access, meet & greet, and premium amenities.",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <h4 className="text-white font-medium text-lg">Frequent Used Tickets</h4>
      
      {/* Frequent Tickets */}
      <div className="space-y-4">
        {frequent.map((ticket) => (
          <div
            key={ticket.name}
            className="bg-[#1a1a1a] rounded-lg p-4 space-y-3"
          >
            <div className="flex justify-between items-start">
              <div>
                <h5 className="text-white font-medium text-sm">{ticket.name}</h5>
                <p className="text-gray-400 text-xs mt-1">{ticket.desc}</p>
              </div>
              <span className="text-cyan-400 font-bold text-lg">${ticket.price}</span>
            </div>
            <button className="w-full bg-cyan-400 hover:bg-cyan-300 text-black font-medium py-2 rounded-md text-sm transition">
              Select
            </button>
          </div>
        ))}
      </div>

      {/* Create New Ticket */}
      <div className="border-2 border-dashed border-gray-600 rounded-lg p-6 text-center hover:border-cyan-400 transition cursor-pointer">
        <Plus size={32} className="text-cyan-400 mx-auto mb-2" />
        <span className="text-white font-medium">Create New Ticket</span>
      </div>

      {/* Usage Statistics */}
      <div className="space-y-3">
        <h4 className="text-white font-medium">Usage Statistics</h4>
        <div className="bg-[#1a1a1a] rounded-lg p-4">
          <div className="flex justify-between items-center mb-2">
            <span className="text-gray-400 text-sm">Tickets Sent</span>
            <span className="text-white text-sm font-medium">45/100</span>
          </div>
          <div className="w-full bg-gray-700 rounded-full h-2">
            <div 
              className="bg-cyan-400 h-2 rounded-full" 
              style={{ width: "45%" }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
