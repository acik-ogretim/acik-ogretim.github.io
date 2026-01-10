# Chat System Documentation

## 📚 Overview
The "Açık Öğretim Asistanı" is a client-side AI chatbot designed to help students with questions about Anadolu University and Istanbul University Open Education Faculties. It emphasizes privacy, speed, and a modern user experience.

## 🏗 Architecture
The chat system is built using **React**, **Astro**, and the **Vercel AI SDK**.

### key Characteristics
- **Client-Side Only**: No messages are sent to a backend database. All chat history is stored locally in the user's browser (`localStorage`).
- **Direct API Access**: The client communicates directly with the Google Gemini API using the user's API Key.
- **Streaming First**: Responses are streamed token-by-token for a responsive feel.

## 🎨 User Interface (UI)

### 1. Main Layout
- **Sticky Header**: Displays the assistant name and the currently active model (e.g., Gemini Flash).
- **Chat Container**: A central scrollable area for messages, with bottom padding to accommodate the floating input.
- **Floating Input**: A modern "bubble-style" input field that floats at the bottom of the screen, featuring a translucent gradient background for seamless scrolling.

### 2. Message Rendering
- **Markdown Support**: Messages support rich text formatting (bold, italic, lists, code blocks) via `react-markdown`.
- **User/Assistant Distinction**: Messages are clearly separated by alignment and styling. Use of `ai-elements` styling conventions.
- **Streaming Feedback**: A custom `Loader` component indicates when the AI is processing.

### 3. Sidebar & History
- **Session Management**: Users can create new chats, switch between past conversations, and delete old sessions.
- **Grouping**: Chats are grouped by time (Today, Yesterday, Last 7 Days, etc.).
- **Mobile Responsive**: The sidebar acts as a drawer on mobile devices.

### 4. Settings
- **API Key Management**: A secure modal allows users to input their Google Gemini API Key. The key is stored in `localStorage` and never transmitted to our servers.

## 🔌 Technical Implementation

### Core Components
- **`Chatbot.tsx`**: The main controller. Handles state (`messages`, `input`, `isLoading`), manages the side effects of streaming, and renders the UI layout.
- **`gemini-client.ts`**: A utility layer wrapping the Vercel AI SDK (`streamText`) to communicate with Google's Generative AI. It handles authentication and model selection.
- **`global.css`**: Defines the CSS variables (`--bg-color`, `--card-bg`) ensuring the chat themes (Light/Dark/Sepia) work consistent across the Floating Input and Sidebar.

### `ai-elements` Integration
We have partially integrated components from the `agent-starter` kit for a premium feel:
- **PromptInput**: Advanced input with auto-resize and attachment support (UI only currently).
- **ChainOfThought**: (Ready for integration) Components to display "Thinking" processes if the model supports reasoning tokens.

## 🚀 Capabilities & Models
The system currently supports the following Gemini models, configurable via `gemini-client.ts`:
- **Gemini Flash Lite**: Fastest, lowest latency.
- **Gemini Flash**: Balanced performance.
- **Gemini Pro**: High intelligence for complex queries.

## 🔮 Future Roadmap
- **Reasoning Display**: Enable the `ChainOfThought` UI to show the model's internal reasoning steps.
- **Tool Use**: Integrate client-side tools (e.g., searching the static JSON course data) for more accurate answers.
- **Artifacts**: Display strict structured content (tables, code) in dedicated UI blocks.
