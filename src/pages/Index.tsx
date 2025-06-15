
import { Link } from "react-router-dom";

const Index = () => {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background">
      <div className="text-center">
        <h1 className="text-4xl font-bold mb-4">Welcome to Your Ticket Dashboard</h1>
        <p className="text-xl text-muted-foreground mb-8">
          Start building your event ticketing workflow here!
        </p>
        <Link
          to="/cash-tickets"
          className="inline-block rounded-lg bg-cyan-400 text-black px-6 py-3 font-bold text-lg shadow transition hover:bg-cyan-300"
        >
          Go to Cash Tickets Page
        </Link>
      </div>
    </div>
  );
};

export default Index;
