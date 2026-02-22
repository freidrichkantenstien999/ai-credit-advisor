import ChatItem from "./ChatItem"

const chats = [
  { id: 1, title: "Best credit card for travel" },
  { id: 2, title: "Cashback vs Rewards" },
  { id: 3, title: "Student credit cards" },
]

export default function ChatList() {
  return (
    <div className="flex-1 overflow-y-auto p-2 space-y-2">
      {chats.map(chat => (
        <ChatItem key={chat.id} title={chat.title} />
      ))}
    </div>
  )
}