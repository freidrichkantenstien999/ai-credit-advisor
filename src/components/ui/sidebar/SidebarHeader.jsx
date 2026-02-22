import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function SidebarHeader() {
  return (
    <div className="p-4 border-b border-white/20">
      <Button className="w-full bg-white/20 hover:bg-white/30 text-white rounded-xl flex gap-2">
        <Plus size={18} />
        New Chat
      </Button>
    </div>
  )
}