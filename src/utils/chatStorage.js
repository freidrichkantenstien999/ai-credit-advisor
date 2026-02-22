export const loadChats = () => {
  const data = localStorage.getItem("diddyblud_chats")
  return data ? JSON.parse(data) : []
}

export const saveChats = (chats) => {
  localStorage.setItem("diddyblud_chats", JSON.stringify(chats))
}
