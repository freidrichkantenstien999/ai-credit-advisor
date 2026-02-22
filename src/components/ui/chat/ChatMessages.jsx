import { ScrollArea } from "@/components/ui/scroll-area"

export default function ChatMessages() {
  return (
    <ScrollArea className="flex-1 p-6">
      <div className="space-y-4">
        <div className="bg-white/20 text-white p-4 rounded-2xl max-w-[80%]">
          Hi, please introduce yourself!
        </div>

        <div className="bg-white/30 text-white p-4 rounded-2xl max-w-[80%]">
          I’m diddyblud, your friendly credit card advisor. Ask me anything about
          rewards, cashback, or choosing the best card for you.
        </div>
      </div>
    </ScrollArea>
  )
}