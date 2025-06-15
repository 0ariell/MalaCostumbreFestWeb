
export function Topbar() {
  return (
    <header className="flex items-center justify-between h-16 px-10 bg-[#232627] border-b border-[#232627]">
      <h2 className="text-xl font-semibold text-white tracking-tight">Cash Tickets</h2>
      <div className="flex items-center gap-4">
        <span className="bg-gray-800 px-4 py-2 rounded-lg font-semibold text-white">
          Credit Balance&nbsp;
          <span className="text-cyan-300 text-lg">$1,250.00</span>
        </span>
      </div>
    </header>
  );
}
