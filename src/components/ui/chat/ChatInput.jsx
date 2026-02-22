import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"

export default function ChatInput() {
  return (
    <div className="p-4 border-t border-white/20 flex items-center gap-3">
      <Input
        className="bg-white/20 text-white placeholder:text-white/60"
        placeholder="Ask about the best credit card for you..."
      />
      <Button className="rounded-xl">Send</Button>
    </div>
  )
}