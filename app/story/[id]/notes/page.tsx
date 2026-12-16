import { Suspense } from "react";
import Notes from "../../../../components/notes/Notes";
import "./notes.css";

export default function NotesPage() {
  return <Suspense><Notes /></Suspense>;
}
