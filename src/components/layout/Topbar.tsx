
export function Topbar() {
  return (
    <header className="flex items-center justify-between h-16 px-6 bg-[#2a2a2a] border-b border-gray-700">
      <h2 className="text-xl font-medium text-white">Cash Tickets</h2>
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-gray-400 text-sm">Credit Balance</span>
          <span className="text-cyan-400 font-bold text-lg">$1,250.00</span>
        </div>
      </div>
    </header>
  );
}
