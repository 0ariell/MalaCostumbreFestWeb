
import { useState } from "react";
import { TicketForm } from "@/components/cash-tickets/TicketForm";
import { RecentlySentTicketsTable } from "@/components/cash-tickets/RecentlySentTicketsTable";
import { FrequentTicketsPanel } from "@/components/cash-tickets/FrequentTicketsPanel";

const tabs = [
  "Individual Ticket",
  "Delegated Tickets",
  "Import from Excel",
  "Ticket History",
];

export default function CashTicketsPage() {
  const [activeTab, setActiveTab] = useState(0);

  return (
    <div className="flex bg-[#1a1a1a] min-h-screen">
      {/* MAIN COLUMN */}
      <main className="flex-1 flex flex-col px-6 py-6">
        {/* Tabs row */}
        <div className="flex gap-8 mb-6 border-b border-gray-700">
          {tabs.map((tab, idx) => (
            <button
              key={tab}
              onClick={() => setActiveTab(idx)}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors
                ${activeTab === idx
                  ? "border-cyan-400 text-cyan-400"
                  : "border-transparent hover:text-gray-300 text-gray-400"
                }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Main content per tab */}
        {activeTab === 0 && (
          <div className="flex-1">
            <TicketForm />
            <RecentlySentTicketsTable />
          </div>
        )}
        {activeTab !== 0 && (
          <div className="bg-[#2a2a2a] mt-6 rounded-lg h-[400px] flex items-center justify-center text-gray-400 text-xl font-medium">
            {tabs[activeTab]} coming soon...
          </div>
        )}
      </main>

      {/* RIGHT PANEL */}
      <aside className="w-80 bg-[#2a2a2a] px-6 py-6 border-l border-gray-700">
        <FrequentTicketsPanel />
      </aside>
    </div>
  );
}
