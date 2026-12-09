"use client";
// Re-mounts on every navigation: each screen eases in. The nav lives in the layout, so it stays put.
import { motion } from "motion/react";
import { EASE_OUT } from "@/components/motion";

export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: EASE_OUT }}>
      {children}
    </motion.div>
  );
}
