import SidebarHeader from "./SidebarHeader"
import ChatList from "./ChatList"

export default function Sidebar() {
  return (
    <aside className="w-72 h-screen bg-gradient-to-b from-purple-600 to-pink-600 text-white flex flex-col">
      <SidebarHeader />
      <ChatList />
    </aside>
  )
}