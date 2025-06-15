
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
    <div className="flex bg-[#181A1B] min-h-screen max-h-screen">
      {/* MAIN COLUMN */}
      <main className="flex-1 flex flex-col items-stretch px-8 pb-10 pt-7 overflow-y-auto">
        {/* Tabs row */}
        <div className="flex gap-5 mb-2 border-b border-gray-700">
          {tabs.map((tab, idx) => (
            <button
              key={tab}
              onClick={() => setActiveTab(idx)}
              className={`px-3 pb-2 text-lg font-medium border-b-2 transition-colors
                ${activeTab === idx
                  ? "border-cyan-400 text-cyan-300"
                  : "border-transparent hover:text-cyan-200 text-muted-foreground"
                }`}
            >
              {tab}
            </button>
          ))}
        </div>
        {/* Main content per tab */}
        {activeTab === 0 && (
          <>
            <TicketForm />
            <RecentlySentTicketsTable />
          </>
        )}
        {activeTab !== 0 && (
          <div className="bg-[#232627] mt-7 rounded-xl h-[400px] flex items-center justify-center text-muted-foreground text-xl font-medium shadow-inner">
            {tabs[activeTab]} coming soon...
          </div>
        )}
      </main>
      {/* RIGHT PANEL */}
      <aside className="w-[340px] bg-[#232627] border-l border-[#232627] px-6 pt-7 pb-4 flex flex-col gap-6 min-h-screen">
        <FrequentTicketsPanel />
      </aside>
    </div>
  );
}
