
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
    <div className="flex flex-col gap-5">
      {/* Frequent Used Tickets */}
      <section>
        <h4 className="text-white font-bold mb-3 text-base">Frequent Used Tickets</h4>
        <div className="flex flex-col gap-3">
          {frequent.map((t) => (
            <div
              className="bg-[#181A1B] p-4 rounded-lg border border-[#313336] flex flex-col gap-1"
              key={t.name}
            >
              <div className="flex justify-between items-center">
                <span className="font-semibold text-white">{t.name}</span>
                <span className="text-cyan-400 font-bold text-base">${t.price}</span>
              </div>
              <div className="text-xs text-muted-foreground mb-1">
                {t.desc}
              </div>
              <button className="mt-1 px-4 py-1 bg-cyan-400 hover:bg-cyan-300 font-semibold text-black rounded-lg transition w-max shadow shadow-cyan-200">
                Select
              </button>
            </div>
          ))}
        </div>
      </section>
      {/* Create New Ticket button */}
      <button className="bg-[#181A1B] w-full flex flex-col items-center justify-center border border-dashed border-[#313336] rounded-lg py-6 mt-2 hover:bg-cyan-900/20 transition">
        <span className="text-3xl text-cyan-400 mb-1">+</span>
        <span className="font-semibold text-white">Create New Ticket</span>
      </button>
      {/* Usage Statistics */}
      <section>
        <h4 className="text-white font-bold text-base mb-3">Usage Statistics</h4>
        <div className="bg-[#181A1B] rounded-lg p-4 flex flex-col items-start">
          <div className="font-medium text-xs text-white mb-1 mb-2">Tickets Sent</div>
          <div className="relative w-full h-3 rounded bg-[#232627] overflow-hidden mb-1">
            <div
              className="absolute left-0 top-0 h-full bg-cyan-400 rounded"
              style={{ width: "45%" }}
            />
          </div>
          <span className="text-white font-semibold text-xs mt-2">45/100</span>
        </div>
      </section>
    </div>
  );
}
