# CodeCraft: Distributed Systems Challenge

CodeCraft tested collegiate systems programmers with rigorous distributed computing challenges. 🛡️

Participants engineered custom distributed consensus mechanisms, partition-tolerant key-value stores, and low-latency event processors tested against automated chaos injection harnesses.

---

## 📜 Challenge Overview

Teams implemented:
1. **Raft Consensus Protocols:** Dynamic membership changes and leader election guarantees under simulated network latency.
2. **Chaos Simulation Testing:** Systems evaluated via Jepsen-style automated test runners testing linearizability and split-brain tolerance.
3. **High-Throughput Streaming:** Event streaming engines achieving sub-millisecond p99 latencies under high concurrency.

---

## 🏅 Concluded Results

- **1st Place:** Team *KernelPanics* — 99.98% availability under 40% packet drop chaos test.
- **2nd Place:** Team *ByteVortex* — Zero-copy high-throughput message broker implementation in Rust.
- **3rd Place:** Team *ConsensusForge* — Minimal Raft distributed key-value store with snapshotting.

