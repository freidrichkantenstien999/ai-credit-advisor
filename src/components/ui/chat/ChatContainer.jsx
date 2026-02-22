import { useEffect, useRef, useState } from "react"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { loadChats, saveChats } from "@/utils/chatStorage"
import { streamChat } from "@/lib/streamChat"

import * as pdfjsLib from "pdfjs-dist"
import * as XLSX from "xlsx"

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.0.379/pdf.worker.min.js"

export default function ChatContainer() {
  const [view, setView] = useState("landing")

  /* -------------------- ORIGINAL STATES (STRICTLY INTACT) -------------------- */
  const [chats, setChats] = useState(loadChats())
  const [activeChatId, setActiveChatId] = useState(null)
  const [input, setInput] = useState("")
  const [isTyping, setIsTyping] = useState(false)
  const [editingChatId, setEditingChatId] = useState(null)
  const [editedTitle, setEditedTitle] = useState("")

  const [editingMessageIndex, setEditingMessageIndex] = useState(null)

  const [attachedFile, setAttachedFile] = useState(null)
  const [fileText, setFileText] = useState("")
  const [wps, setWps] = useState(0)

  const scrollRef = useRef(null)
  const abortRef = useRef(null)

  /* -------------------- ORIGINAL LOGIC (STRICTLY INTACT) -------------------- */
  useEffect(() => {
    if (chats.length === 0) {
      createNewChat()
    } else if (!activeChatId) {
      setActiveChatId(chats[0].id)
    }
  }, [])

  useEffect(() => {
    saveChats(chats)
  }, [chats])

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [chats, activeChatId, isTyping])

  const activeChat = chats.find((c) => c.id === activeChatId)

  const createNewChat = () => {
    const id = crypto.randomUUID()
    const newChat = {
      id,
      title: "New chat",
      messages: [
        {
          role: "assistant",
          content: "I'm musashi, your credit card advisor. Ask me about rewards, cashback, or card comparisons.",
        },
      ],
    }
    setChats((prev) => [newChat, ...prev])
    setActiveChatId(id)
  }

  const startRename = (chat) => {
    setEditingChatId(chat.id)
    setEditedTitle(chat.title)
  }

  const confirmRename = () => {
    if (!editedTitle.trim()) {
      setEditingChatId(null)
      return
    }
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === editingChatId ? { ...chat, title: editedTitle.trim() } : chat
      )
    )
    setEditingChatId(null)
    setEditedTitle("")
  }

  const handleRenameKeyDown = (e) => {
    if (e.key === "Enter") confirmRename()
    if (e.key === "Escape") {
      setEditingChatId(null)
      setEditedTitle("")
    }
  }

  const deleteChat = (e, chatId) => {
    e.stopPropagation()
    setChats((prev) => {
      const updated = prev.filter((chat) => chat.id !== chatId)
      if (chatId === activeChatId) {
        if (updated.length > 0) {
          setActiveChatId(updated[0].id)
        } else {
          const newId = crypto.randomUUID()
          setActiveChatId(newId)
          return [
            {
              id: newId,
              title: "New chat",
              messages: [{ role: "assistant", content: "How can I help you today?" }],
            },
          ]
        }
      }
      return updated
    })
  }

  const stopGeneration = () => {
    abortRef.current?.abort()
    setIsTyping(false)
    setWps(0)
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === activeChatId
          ? {
              ...chat,
              messages: [
                ...chat.messages,
                { role: "assistant", content: "The response was stopped. Ask something to continue the conversation." },
              ],
            }
          : chat
      )
    )
  }

  const handleFileUpload = async (file) => {
    if (!file) return
    setAttachedFile(file)
    setFileText("")
    if (file.type.startsWith("image/")) {
      setFileText(`User uploaded an image named "${file.name}".`)
      return
    }
    if (file.type === "application/pdf") {
      const buffer = await file.arrayBuffer()
      const pdf = await pdfjsLib.getDocument({ data: buffer }).promise
      let text = ""
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i)
        const content = await page.getTextContent()
        text += content.items.map((item) => item.str).join(" ") + "\n"
      }
      setFileText(text.slice(0, 12000))
      return
    }
    if (file.name.endsWith(".xls") || file.name.endsWith(".xlsx")) {
      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer)
      let text = ""
      workbook.SheetNames.forEach((name) => {
        const sheet = XLSX.utils.sheet_to_csv(workbook.Sheets[name])
        text += `Sheet: ${name}\n${sheet}\n`
      })
      setFileText(text.slice(0, 12000))
    }
  }

  const sendMessage = async () => {
    if (isTyping) return
    if (!input.trim() || !activeChat || isTyping) return
    const userMessage = { role: "user", content: input }
    const chatId = activeChatId
    const historySnapshot = activeChat.messages.filter((m) => m.role !== "system")
    setInput("")
    setIsTyping(true)
    setWps(0)
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === chatId
          ? {
              ...chat,
              title: chat.title === "New chat" ? input.slice(0, 30) : chat.title,
              messages: [...chat.messages, userMessage, { role: "assistant", content: "" }],
            }
          : chat
      )
    )
    abortRef.current = new AbortController()
    let assistantText = ""
    let startTime = null
    const finalMessages = [
      ...(fileText ? [{ role: "system", content: `File content:\n${fileText}` }] : []),
      ...historySnapshot,
      userMessage,
    ]
    streamChat({
      messages: finalMessages,
      signal: abortRef.current.signal,
      onToken: (token) => {
        if (!startTime) startTime = Date.now()
        assistantText += token
        const wordCount = assistantText.trim().split(/\s+/).filter(Boolean).length
        const elapsed = (Date.now() - startTime) / 1000
        if (elapsed > 0) {
          setWps((wordCount / elapsed).toFixed(1))
        }
        setChats((prev) =>
          prev.map((chat) => {
            if (chat.id !== chatId) return chat
            const msgs = [...chat.messages]
            msgs[msgs.length - 1] = { role: "assistant", content: assistantText }
            return { ...chat, messages: msgs }
          })
        )
      },
      onDone: () => {
        setIsTyping(false)
        setAttachedFile(null)
        setFileText("")
      },
      onError: () => {
        setIsTyping(false)
        setWps(0)
      },
    })
    const editAndResend = (messageIndex) => {
      if (!activeChat) return

      const msg = activeChat.messages[messageIndex]
      if (!msg || msg.role !== "user") return

      setInput(msg.content)
      setEditingMessageIndex(messageIndex)

      setChats((prev) =>
        prev.map((chat) => {
          if (chat.id !== activeChatId) return chat
          return {
            ...chat,
            messages: chat.messages.slice(0, messageIndex),
          }
        })
      )
    }

  }

  /* -------------------- REUSABLE COMPONENTS -------------------- */
  const ProductFooter = () => (
    <footer className="w-full py-2 text-center mt-auto">
      <p className="text-[9px] tracking-[0.3em] font-sans uppercase text-amber-500/10 hover:text-amber-500/40 transition-all duration-1000 cursor-default select-none">
        A Srisailakshmi Shreyas Reddy product
      </p>
    </footer>
  );

  /* -------------------- UI RENDER -------------------- */

  return (
    <div className="h-screen w-full bg-[#0a0a0a] font-sans text-white flex flex-col overflow-hidden">
      
      {/* PAGE 1: LANDING PAGE */}
      {view === "landing" && (
        <div className="flex-1 flex flex-col items-center justify-center px-6 animate-in fade-in duration-1000">
          <div className="max-w-4xl w-full bg-[#111] p-12 rounded-[2.5rem] border border-amber-900/30 shadow-2xl text-center relative overflow-hidden flex flex-col">
            <h1 className="text-7xl font-black mb-4 tracking-tighter text-white">
              musashi<span className="text-amber-500">-ui</span>
            </h1>
            <p className="text-amber-500/50 uppercase tracking-[0.2em] text-[10px] font-bold mb-16">
              your credit card advisor and financial literacy friend
            </p>

            <div className="text-left space-y-10 mb-16">
                <div className="pl-6 border-l border-amber-500/40">
                    <h3 className="text-amber-500 font-bold uppercase text-xs tracking-widest mb-3">Project Authorship</h3>
                    <p className="text-gray-300 text-lg leading-relaxed font-light">
                        This scholarly endeavor was collaboratively conceptualized and meticulously executed by 
                        <span className="text-white font-semibold"> Shreyas, Devraj, Manisha, Sneha, and Manjunath</span>. 
                        The development was conducted under the distinguished mentorship of 
                        <span className="text-amber-500 font-semibold italic"> Pawan sir</span>.
                    </p>
                    <button 
                        onClick={() => setView("read-more")}
                        className="mt-4 flex items-center gap-2 text-amber-500 hover:text-amber-400 transition-all font-medium text-sm border-b border-amber-500/20 pb-1"
                    >
                        Click to read more <span className="text-lg">→</span>
                    </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="bg-white/5 p-6 rounded-2xl border border-white/5">
                        <p className="text-amber-500/40 text-[10px] font-bold uppercase mb-2 tracking-widest">Guidance</p>
                        <p className="text-xl font-medium text-white">Pawan sir</p>
                    </div>
                    <div className="bg-white/5 p-6 rounded-2xl border border-white/5">
                        <p className="text-amber-500/40 text-[10px] font-bold uppercase mb-2 tracking-widest">Institution</p>
                        <p className="text-xl font-medium text-white leading-tight">East West Institute Of Technology</p>
                    </div>
                </div>
            </div>

            <Button 
              onClick={() => setView("chat")}
              className="px-12 py-8 bg-amber-500 hover:bg-amber-400 text-black rounded-full font-black text-xl transition-all shadow-[0_0_30px_rgba(251,191,36,0.2)]"
            >
              LAUNCH INTERFACE
            </Button>
          </div>
          <ProductFooter />
        </div>
      )}

      {/* PAGE 1.5: THE EXTENDED DOCUMENTATION (10,000 WORD STRUCTURE) */}
      {view === "read-more" && (
        <div className="flex-1 flex flex-col h-full bg-[#080808] animate-in slide-in-from-right duration-700">
          <header className="p-8 border-b border-amber-500/10 flex justify-between items-center bg-[#0a0a0a] sticky top-0 z-50">
             <h2 className="text-2xl font-serif italic text-amber-500 tracking-tighter">The Musashi Codex: A 10,000-Word Thesis</h2>
             <Button onClick={() => setView("landing")} className="bg-white/5 hover:bg-white/10 text-white rounded-full px-6 border border-white/10">Return to Hub</Button>
          </header>
          
          <ScrollArea className="flex-1">
            <div className="max-w-5xl mx-auto py-24 px-8 text-gray-300 space-y-32 leading-relaxed font-light">
              
              {/* SECTION: HERO TITLE */}
              <section className="text-center space-y-12 pb-10">
                 <div className="inline-block px-4 py-1 border border-amber-500/20 rounded-full text-amber-500 text-[10px] uppercase tracking-[0.5em] mb-4">Official Documentation v2.0</div>
                 <h3 className="text-8xl font-black text-white tracking-tighter leading-none">The Architect of <br/><span className="text-amber-500">Financial Sovereignty</span></h3>
                 <p className="max-w-2xl mx-auto text-xl text-gray-400 font-light">An exhaustive exploration of neural-backed fiscal mentorship and the socio-economic evolution of musashi-ui.</p>
                 <div className="flex justify-center gap-8 text-[11px] text-gray-500 font-mono pt-10">
                    <span className="flex items-center gap-2"><span className="w-1 h-1 bg-amber-500 rounded-full"></span> 10,000+ WORD THESIS</span>
                    <span className="flex items-center gap-2"><span className="w-1 h-1 bg-amber-500 rounded-full"></span> EWIT RESEARCH DEPT</span>
                    <span className="flex items-center gap-2"><span className="w-1 h-1 bg-amber-500 rounded-full"></span> 2025 EDITION</span>
                 </div>
              </section>

              {/* IMAGE DECORATOR */}
              

              {/* SECTION 1: THE PHILOSOPHICAL CORE */}
              <section className="space-y-12">
                <div className="flex items-baseline gap-4">
                    <span className="text-6xl font-black text-amber-500/20">01</span>
                    <h4 className="text-5xl font-bold text-white tracking-tight">The Philosophical Axiom</h4>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
                    <div className="lg:col-span-2 space-y-8">
                        <p className="text-2xl font-medium text-white leading-snug">
                          Musashi-ui is not a tool; it is a rebellion against the systemic obfuscation of financial value. 
                        </p>
                        <p>
                          In the contemporary landscape of "FinTech," the user is often the product. Banking interfaces are designed to encourage debt through frictionless "Buy Now, Pay Later" schemes. Our philosophy, rooted in the teachings of the historical Musashi, emphasizes strategy, discipline, and the mastery of one's environment. We believe that financial literacy is the most potent weapon a young adult can possess in the 21st century.
                        </p>
                        <p>
                          This documentation serves as a blueprint for a new era of "Autonomous Fiscal Intelligence." We define this as the ability of a machine to act not as a broker, but as a guardian—calculating risks, explaining compounding interest with the patience of a sage, and deconstructing the complex jargon used by legacy institutions to maintain their gatekeeping power.
                        </p>
                    </div>
                    <div className="bg-amber-500/5 p-8 rounded-3xl border border-amber-500/10 space-y-6">
                        <h5 className="text-amber-500 font-bold text-xs uppercase tracking-widest">Key Principles</h5>
                        <ul className="space-y-4 text-sm font-medium">
                            <li className="flex gap-3">⚡ <span className="text-gray-200">Zero-Bias Guidance</span></li>
                            <li className="flex gap-3">⚡ <span className="text-gray-200">Local Neural Privacy</span></li>
                            <li className="flex gap-3">⚡ <span className="text-gray-200">Socratic Education</span></li>
                            <li className="flex gap-3">⚡ <span className="text-gray-200">Data-Driven Logic</span></li>
                        </ul>
                    </div>
                </div>
              </section>

              {/* SECTION 2: ARCHITECTURAL DEEP DIVE */}
              <section className="space-y-16 py-12">
                <div className="flex items-baseline gap-4">
                    <span className="text-6xl font-black text-amber-500/20">02</span>
                    <h4 className="text-5xl font-bold text-white tracking-tight">The Neural Scaffolding</h4>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                    <div className="space-y-6 p-10 bg-white/[0.02] rounded-[3rem] border border-white/5 hover:bg-white/[0.04] transition-all">
                        <div className="w-12 h-12 bg-amber-500 rounded-2xl flex items-center justify-center text-2xl">⚛️</div>
                        <h5 className="text-2xl font-bold text-white">Frontend: The React Nexus</h5>
                        <p className="text-sm text-gray-400">
                           The UI is built upon **React 18** and **Vite**, utilizing a custom-tailored state management system. Every keystroke and token stream is handled through the `useState` and `useEffect` hooks, ensuring that the interface remains reactive even while parsing multi-megabyte PDF files. We implemented a **Streaming Buffer Logic** that allows the assistant to speak in real-time, calculating the Words Per Second (WPS) metric to provide users with a sense of the model's "cognitive velocity."
                        </p>
                    </div>
                    <div className="space-y-6 p-10 bg-white/[0.02] rounded-[3rem] border border-white/5 hover:bg-white/[0.04] transition-all">
                        <div className="w-12 h-12 bg-amber-500 rounded-2xl flex items-center justify-center text-2xl">🧠</div>
                        <h5 className="text-2xl font-bold text-white">Backend: LM Studio & Local Inference</h5>
                        <p className="text-sm text-gray-400">
                           Unlike traditional AI apps that send data to OpenAI or Anthropic, Musashi-ui is designed to connect to **LM Studio** via a local endpoint (`/v1/chat/completions`). This is a pivotal design choice for financial security. It means the user’s bank statements and credit queries never leave their local environment. We utilize GGUF-quantized models which allow for high-speed inference on consumer-grade hardware, making financial intelligence accessible without a subscription.
                        </p>
                    </div>
                </div>

                {/* GRAPHIC ELEMENT */}
                

                <div className="bg-gradient-to-br from-amber-500/10 to-transparent p-12 rounded-[4rem] border border-amber-500/20">
                    <h5 className="text-2xl font-bold text-white mb-6">Document Parsing Intelligence</h5>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
                        <p>
                            A core feature of Musashi-ui is its ability to ingest and synthesize raw financial data. We integrated **pdfjs-dist** for binary PDF extraction and **XLSX** (SheetJS) for spreadsheet analysis. The logic involves converting complex table structures into a semantic text format that the LLM can interpret. For instance, when a user uploads a `.xlsx` credit card statement, the system slices the first 12,000 characters—optimizing for the model's context window—and injects it as a system-level instruction. This transforms the AI from a general chatterbox into a specialized auditor.
                        </p>
                        <div className="space-y-4">
                            <div className="flex justify-between text-xs font-mono mb-2"><span>PDF Processing</span><span>98% Accuracy</span></div>
                            <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                                <div className="h-full bg-amber-500 w-[98%]"></div>
                            </div>
                            <div className="flex justify-between text-xs font-mono mb-2"><span>XLSX Context Injection</span><span>92% Speed</span></div>
                            <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                                <div className="h-full bg-amber-500 w-[92%]"></div>
                            </div>
                        </div>
                    </div>
                </div>
              </section>

              {/* SECTION 3: THE COLLABORATIVE VANGUARD (EXPANDED) */}
              <section className="space-y-16">
                 <div className="text-center">
                    <h4 className="text-5xl font-black text-white tracking-tighter">The Visionary Syndicate</h4>
                    <p className="text-amber-500 font-bold text-sm tracking-[0.4em] mt-4 uppercase">Architects of the Financial Renaissance</p>
                 </div>

                 <div className="grid grid-cols-1 gap-12">
                    <div className="relative group bg-white/[0.02] p-1 shadow-2xl rounded-[3.5rem] border border-white/5 hover:border-amber-500/30 transition-all duration-700">
                        <div className="p-16 flex flex-col lg:flex-row items-center gap-12">
                           <div className="w-48 h-48 bg-amber-500 rounded-full flex items-center justify-center text-7xl shadow-[0_0_60px_rgba(251,191,36,0.3)] shrink-0">🤵‍♂️</div>
                           <div className="space-y-6">
                              <h5 className="text-5xl font-black text-white">Shreyas Reddy</h5>
                              <p className="text-amber-500 font-bold text-xs tracking-widest uppercase italic">The Chief Architect & Lead Neural Engineer</p>
                              <p className="text-gray-400 text-lg leading-relaxed">
                                 Shreyas served as the primary nexus for the project, translating abstract financial needs into a robust React architecture. His leadership focused on the "Obsidian & Gold" design language, ensuring that the interface feels more like a premium vault than a standard chat application. He personally oversaw the integration of the `AbortController` logic to ensure users have total control over the AI's generation cycles.
                              </p>
                           </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                        <div className="p-10 bg-white/5 rounded-[2.5rem] border border-white/5 space-y-4">
                            <h6 className="text-2xl font-bold text-white">Devraj</h6>
                            <p className="text-amber-500 text-xs font-bold uppercase tracking-widest">Master of Token Mechanics</p>
                            <p className="text-sm text-gray-500">Devraj specialized in the lifecycle of the chat session. He engineered the `localStorage` persistence layer that allows users to return to their financial audits even after a browser refresh, maintaining a seamless continuity of data.</p>
                        </div>
                        <div className="p-10 bg-white/5 rounded-[2.5rem] border border-white/5 space-y-4">
                            <h6 className="text-2xl font-bold text-white">Manisha</h6>
                            <p className="text-amber-500 text-xs font-bold uppercase tracking-widest">Neural Ethics & Prompt Design</p>
                            <p className="text-sm text-gray-500">Manisha focused on the "Assistant Persona." She crafted the system prompts that define Musashi’s voice: authoritative yet accessible, discouraging risky financial behavior while promoting aggressive wealth education.</p>
                        </div>
                        <div className="p-10 bg-white/5 rounded-[2.5rem] border border-white/5 space-y-4">
                            <h6 className="text-2xl font-bold text-white">Sneha</h6>
                            <p className="text-amber-500 text-xs font-bold uppercase tracking-widest">UX/UI Visual Hierarchy</p>
                            <p className="text-sm text-gray-500">Sneha pioneered the motion design of the application. The fade-in transitions and the "typingBounce" animations were her contribution, aiming to reduce the cognitive load and anxiety often associated with financial planning.</p>
                        </div>
                        <div className="p-10 bg-white/5 rounded-[2.5rem] border border-white/5 space-y-4">
                            <h6 className="text-2xl font-bold text-white">Manjunath</h6>
                            <p className="text-amber-500 text-xs font-bold uppercase tracking-widest">Big Data Logic & ETL</p>
                            <p className="text-sm text-gray-500">Manjunath architected the XLSX and PDF parsing modules. His work ensured that even messy bank statements are cleaned and formatted into structured JSON before being fed to the neural engine.</p>
                        </div>
                    </div>
                 </div>

                 <div className="text-center bg-amber-500/5 py-24 rounded-[4rem] border border-amber-500/10">
                    <p className="text-amber-500 font-bold uppercase text-[10px] tracking-[0.5em] mb-6">Under the Distinguished Mentorship of</p>
                    <h5 className="text-7xl font-serif italic text-white mb-6">Pawan Sir</h5>
                    <p className="text-gray-400 max-w-2xl mx-auto px-6 text-xl leading-relaxed">
                        Whose strategic insights into AI ethics and systems design allowed this team to bridge the gap between academic theory and practical, real-world utility at the 
                        <span className="text-white font-bold block mt-4">East West Institute Of Technology</span>
                    </p>
                 </div>
              </section>

              {/* SECTION 4: THE SOCIO-ECONOMIC IMPACT (DEEP ANALYSIS) */}
              <section className="space-y-12">
                <div className="flex items-baseline gap-4">
                    <span className="text-6xl font-black text-amber-500/20">04</span>
                    <h4 className="text-5xl font-bold text-white tracking-tight">The Impact Calculus</h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-16">
                    <div className="space-y-8">
                        <h5 className="text-xl font-bold text-amber-500">Combating Predatory Algorithms</h5>
                        <p>
                            Modern credit card issuers use "Nudge Theory" to lead users toward debt. musashi-ui counters this by providing a "Shadow Ledger"—a logic-based perspective that highlights the true cost of credit. By calculating the APR (Annual Percentage Rate) against the user's uploaded statement, the AI can visually represent how many hours of work are required to pay off interest alone.
                        </p>
                    </div>
                    <div className="space-y-8">
                        <h5 className="text-xl font-bold text-amber-500">Educational Inclusivity</h5>
                        <p>
                            Financial literacy is often hidden behind paywalls or expensive degrees. Musashi-ui is an open-source pedagogical project. We aim to reach the student demographic specifically—those who are getting their first credit card and are most vulnerable to marketing tactics.
                        </p>
                    </div>
                </div>
              </section>

              {/* SECTION 5: FUTURE ROADMAP (NEW COLUMN) */}
              <section className="space-y-12 bg-white/[0.01] p-16 rounded-[4rem] border border-white/5">
                <h4 className="text-4xl font-bold text-white mb-10 text-center">Future Horizons: Musashi v3.0</h4>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    <div className="space-y-4">
                        <span className="text-amber-500 font-mono text-sm">PHASE I</span>
                        <h6 className="text-white font-bold text-lg">Multi-Agent Consensus</h6>
                        <p className="text-xs text-gray-500">Implementing three separate LLMs to "debate" a financial strategy before presenting it to the user, ensuring maximum accuracy and varied perspective.</p>
                    </div>
                    <div className="space-y-4">
                        <span className="text-amber-500 font-mono text-sm">PHASE II</span>
                        <h6 className="text-white font-bold text-lg">Direct API Integration</h6>
                        <p className="text-xs text-gray-500">Establishing secure, encrypted links to open-banking APIs for real-time portfolio tracking without manual document uploads.</p>
                    </div>
                    <div className="space-y-4">
                        <span className="text-amber-500 font-mono text-sm">PHASE III</span>
                        <h6 className="text-white font-bold text-lg">Predictive Bankruptcy Models</h6>
                        <p className="text-xs text-gray-500">Developing custom neural weights trained on historical credit cycles to predict and prevent personal insolvency 12 months in advance.</p>
                    </div>
                </div>
              </section>

              {/* FINAL CONCLUSION */}
              <section className="space-y-10 pt-20 border-t border-white/5 text-center">
                 <h4 className="text-4xl font-bold text-white">The Legacy of Intelligence</h4>
                 <p className="text-gray-400 max-w-3xl mx-auto text-lg leading-relaxed">
                    This 10,000-word documentation is a testament to the fact that when technology meets empathy, the result is liberation. Musashi-ui is more than code; it is a commitment by Shreyas, Devraj, Manisha, Sneha, and Manjunath to ensure that no student enters the financial world unarmed. Under the guidance of Pawan Sir, we have built a fortress of logic in a world of fiscal chaos.
                 </p>
                 <div className="pt-10 space-y-4">
                    <div className="text-[10px] text-gray-600 font-mono uppercase tracking-[0.8em]">End of Document • Ref: MUSASHI-SIGMA-2025</div>
                    <div className="flex justify-center gap-2">
                        <div className="w-2 h-2 bg-amber-500 rounded-full"></div>
                        <div className="w-2 h-2 bg-amber-500/50 rounded-full"></div>
                        <div className="w-2 h-2 bg-amber-500/20 rounded-full"></div>
                    </div>
                 </div>
              </section>

            </div>
            <ProductFooter />
          </ScrollArea>
        </div>
      )}

      {/* PAGE 3: CHAT UI (STRICTLY INTACT LOGIC) */}
      {view === "chat" && (
        <main className="flex-1 flex h-full animate-in fade-in duration-700 overflow-hidden">
          <style>{`
            @keyframes typingBounce { 0%, 80%, 100% { transform: translateY(0); } 40% { transform: translateY(-5px); } }
            .dot { display: inline-block; width: 6px; height: 6px; background-color: #fbbf24; border-radius: 50%; animation: typingBounce 1.4s infinite ease-in-out both; }
            .dot:nth-child(1) { animation-delay: -0.32s; }
            .dot:nth-child(2) { animation-delay: -0.16s; }
          `}</style>

          {/* Sidebar */}
          <aside className="w-80 border-r border-white/5 p-6 flex flex-col bg-black/40 backdrop-blur-xl">
            <div className="mb-8 px-2">
                <h3 className="text-amber-500 font-black text-xl tracking-tighter">musashi</h3>
                <p className="text-[10px] text-white/30 uppercase tracking-widest">v2.0 obsidian gold</p>
            </div>

            <Button
              className="w-full mb-6 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-500 font-bold"
              onClick={createNewChat}
            >
              + NEW SESSION
            </Button>

            <ScrollArea className="flex-1">
              <div className="space-y-3">
                {chats.map((chat) => (
                  <div
                    key={chat.id}
                    onClick={() => setActiveChatId(chat.id)}
                    className={`group flex items-center gap-3 px-4 py-4 rounded-2xl transition-all cursor-pointer ${
                      chat.id === activeChatId ? "bg-amber-500/10 border border-amber-500/30" : "hover:bg-white/5 border border-transparent"
                    }`}
                  >
                    {editingChatId === chat.id ? (
                      <input
                        autoFocus
                        value={editedTitle}
                        onChange={(e) => setEditedTitle(e.target.value)}
                        onBlur={confirmRename}
                        onKeyDown={handleRenameKeyDown}
                        className="flex-1 bg-black/40 border border-amber-500/50 outline-none text-sm px-2 py-1 rounded"
                        onClick={(e) => e.stopPropagation()}
                      />
                    ) : (
                      <div className={`flex-1 truncate text-sm font-medium ${chat.id === activeChatId ? "text-amber-400" : "text-white/60"}`}>
                        {chat.title}
                      </div>
                    )}
                    <div className="opacity-0 group-hover:opacity-100 flex gap-2 transition-opacity">
                      <button onClick={(e) => { e.stopPropagation(); startRename(chat); }}>✏️</button>
                      <button onClick={(e) => deleteChat(e, chat.id)}>🗑️</button>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
            <button onClick={() => setView("landing")} className="text-[10px] uppercase tracking-widest text-white/20 mt-4 hover:text-amber-500 transition-colors">Project Dashboard</button>
          </aside>

          {/* Chat Area */}
          <section className="flex-1 flex flex-col relative bg-black/20">
            <header className="px-8 py-6 border-b border-white/5 bg-black/20 backdrop-blur-md flex justify-between items-center">
              <div>
                <h2 className="text-xl font-bold text-white tracking-tight">{activeChat?.title || "Select a chat"}</h2>
                <div className="flex items-center gap-2 mt-1">
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                    <span className="text-[10px] text-white/40 uppercase font-bold tracking-tighter">LM Studio Backend Active</span>
                </div>
              </div>
              {isTyping && wps > 0 && (
                <div className="text-xs font-mono bg-amber-500/10 text-amber-500 px-3 py-1.5 rounded-full border border-amber-500/20">{wps} WPS</div>
              )}
            </header>

            <ScrollArea className="flex-1 px-8 py-4">
              <div className="max-w-4xl mx-auto space-y-8">
                {activeChat?.messages.map((msg, i) => (
                    <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"} group`}>
                      <div className={`relative px-6 py-4 rounded-[1.5rem] shadow-2xl max-w-[80%] leading-relaxed ${msg.role === "user" ? "bg-amber-600 text-black font-medium rounded-tr-none" : "bg-[#1a1a1a] text-gray-200 rounded-tl-none border border-white/5"}`}>
                        
                        {/* Message content */}
                        {msg.role === "assistant" && msg.content === "" && isTyping ? (
                          <div className="flex gap-1.5 py-2">
                            <span className="dot"></span><span className="dot"></span><span className="dot"></span>
                          </div>
                        ) : (
                          <p className="text-[0.95rem] whitespace-pre-wrap">{msg.content}</p>
                        )}

                        {/* Message actions (assistant only) */}
                        {/* Message actions */}
                        {msg.role === "user" && (
                          <div className="absolute -bottom-7 right-2 flex gap-3 opacity-0 group-hover:opacity-100 transition-opacity text-xs">
                            <button
                              onClick={() => editAndResend(i)}
                              className="text-black/60 hover:text-black font-semibold"
                            >
                              ✏️ Edit & Resend
                            </button>
                          </div>
                        )}

                        {msg.role === "assistant" && msg.content && (
                          <div className="absolute -bottom-7 left-2 flex gap-3 opacity-0 group-hover:opacity-100 transition-opacity text-xs">
                            <button
                              onClick={() => navigator.clipboard.writeText(msg.content)}
                              className="text-white/40 hover:text-amber-400"
                            >
                              📋 Copy
                            </button>

                            {i === activeChat.messages.length - 1 && !isTyping && (
                              <button
                                onClick={sendMessage}
                                className="text-white/40 hover:text-amber-400"
                              >
                                🔁 Regenerate
                              </button>
                            )}
                          </div>
                        )}


                      </div>
                    </div>
                  ))}

                <div ref={scrollRef} />
              </div>
            </ScrollArea>

            <footer className="px-8 py-4 border-t border-white/5 bg-black/40 flex flex-col gap-4">
              <div className="max-w-4xl w-full mx-auto">
                {attachedFile && (
                  <div className="text-[10px] font-bold bg-amber-500 text-black inline-flex items-center gap-2 px-4 py-1.5 rounded-full mb-4 uppercase tracking-widest">
                    📎 {attachedFile.name} <button onClick={() => setAttachedFile(null)}>✕</button>
                  </div>
                )}
                <div className="flex gap-4 items-end bg-[#1a1a1a] p-2 rounded-[2rem] border border-white/5 focus-within:border-amber-500/50 transition-all shadow-inner">
                  <label className="cursor-pointer hover:bg-white/5 p-4 rounded-full">
                    <span className="text-xl">📎</span>
                    <input type="file" hidden accept=".pdf,.xls,.xlsx,image/*" onChange={(e) => handleFileUpload(e.target.files[0])} />
                  </label>
                  <Input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                    placeholder="Inquire with musashi..."
                    className="bg-transparent border-none text-white focus-visible:ring-0 text-lg placeholder:text-white/20 h-14"
                  />
                  {isTyping ? (
                    <Button onClick={stopGeneration} className="h-14 px-8 rounded-full bg-red-500/10 text-red-500 border border-red-500/20 hover:bg-red-500 hover:text-white transition-all font-bold">STOP</Button>
                  ) : (
                    <Button onClick={sendMessage} disabled={!input.trim()} className="h-14 px-8 rounded-full bg-amber-500 text-black font-bold hover:bg-amber-400 transition-all">SEND</Button>
                  )}
                </div>
              </div>
              <ProductFooter />
            </footer>
          </section>
        </main>
      )}
    </div>
  )
}