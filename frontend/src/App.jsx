import { useCallback, useEffect, useState } from "react";
import { BrowserProvider, Contract, formatEther, isAddress, parseEther } from "ethers";
import { ABI, CHAIN_ID, CONTRACT_ADDRESS, NETWORK_PARAMS } from "./contract";
import "./App.css";

// ============================================================
// HÀM TIỆN ÍCH
// ============================================================

// Rút gọn địa chỉ ví: 0x1234...abcd
const shorten = (addr) => `${addr.slice(0, 6)}...${addr.slice(-4)}`;

const sameAddress = (a, b) => a.toLowerCase() === b.toLowerCase();

// Lấy thông báo lỗi dễ đọc từ lỗi của ethers / MetaMask / hợp đồng
function parseError(err) {
  if (err?.code === "ACTION_REJECTED") {
    return "Bạn đã từ chối giao dịch trong MetaMask.";
  }
  return (
    err?.revert?.args?.[0] ??
    err?.reason ??
    err?.shortMessage ??
    err?.message ??
    "Có lỗi xảy ra"
  );
}

function formatTimeLeft(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h > 0 ? `${h}g ${m}p ${s}s` : `${m}p ${s}s`;
}

// Trạng thái chiến dịch (tính từ dữ liệu đọc được từ hợp đồng)
function getStatus(c, now) {
  if (c.cancelled) return { label: "Đã hủy – có thể hoàn tiền", tone: "failed" };
  if (now < c.deadline) return { label: "Đang gây quỹ", tone: "active" };
  if (c.raised >= c.goal) {
    return c.withdrawn
      ? { label: "Thành công – đã rút tiền", tone: "success" }
      : { label: "Thành công – chờ rút tiền", tone: "success" };
  }
  return { label: "Thất bại – có thể hoàn tiền", tone: "failed" };
}

// ============================================================
// FORM TẠO CHIẾN DỊCH
// ============================================================
const EMPTY_FORM = { title: "", description: "", goal: "2", minutes: "5" };

function CreateForm({ busy, onCreate }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    const ok = await onCreate(form);
    if (ok) setForm(EMPTY_FORM);
  }

  return (
    <section className="panel">
      <h2>Tạo chiến dịch mới</h2>
      <form onSubmit={submit} className="create-form">
        <label>
          Tiêu đề
          <input value={form.title} onChange={set("title")} placeholder="Ví dụ: Quỹ sách cho trẻ em" required />
        </label>
        <label>
          Mô tả
          <textarea value={form.description} onChange={set("description")} rows={2} placeholder="Mô tả ngắn về chiến dịch" />
        </label>
        <div className="row">
          <label>
            Mục tiêu (ETH)
            <input type="number" min="0" step="any" value={form.goal} onChange={set("goal")} required />
          </label>
          <label>
            Thời hạn (phút)
            <input type="number" min="1" step="1" value={form.minutes} onChange={set("minutes")} required />
          </label>
        </div>
        <button type="submit" disabled={busy}>Tạo chiến dịch</button>
      </form>
    </section>
  );
}

// ============================================================
// THẺ HIỂN THỊ MỘT CHIẾN DỊCH
// ============================================================
function CampaignCard({
  campaign: c,
  account,
  now,
  busy,
  onDonate,
  onWithdraw,
  onRefund,
  onEdit,
  onCancel,
  onCancelDonation,
}) {
  const [amount, setAmount] = useState("0.1");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: c.title, description: c.description });

  const status = getStatus(c, now);
  const ended = now >= c.deadline;
  const reached = c.raised >= c.goal;
  const isOwner = sameAddress(c.owner, account);
  const active = !c.cancelled && !ended; // còn nhận đóng góp / còn sửa, hủy được
  const pct = c.goal > 0n ? Math.min(100, Number((c.raised * 10000n) / c.goal) / 100) : 0;

  function startEdit() {
    setDraft({ title: c.title, description: c.description });
    setEditing(true);
  }

  async function saveEdit() {
    const ok = await onEdit(c.id, draft.title, draft.description);
    if (ok) setEditing(false);
  }

  function confirmCancel() {
    const text =
      "Hủy chiến dịch này? Không thể hoàn tác. Tất cả người đóng góp sẽ được hoàn tiền đầy đủ.";
    if (window.confirm(text)) onCancel(c.id);
  }

  return (
    <article className="card">
      <div className="card-head">
        {editing ? (
          <input
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            aria-label="Tiêu đề"
          />
        ) : (
          <h3>{c.title}</h3>
        )}
        <span className={`badge ${status.tone}`}>{status.label}</span>
      </div>

      {editing ? (
        <textarea
          rows={2}
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          aria-label="Mô tả"
        />
      ) : (
        c.description && <p className="desc">{c.description}</p>
      )}

      <div className="progress">
        <div className="bar" style={{ width: `${pct}%` }} />
      </div>
      <div className="stats">
        <span>
          <b>{formatEther(c.raised)}</b> / {formatEther(c.goal)} ETH ({pct.toFixed(1)}%)
        </span>
        <span>
          {c.cancelled ? "Đã hủy" : ended ? "Đã hết hạn" : `Còn ${formatTimeLeft(c.deadline - now)}`}
        </span>
      </div>

      <div className="meta">
        <span>Mã #{c.id}</span>
        <span>
          Chủ dự án: {shorten(c.owner)}
          {isOwner ? " (bạn)" : ""}
        </span>
        {c.mine > 0n && <span>Bạn đã góp: {formatEther(c.mine)} ETH</span>}
      </div>

      {/* Hàng thao tác của người đóng góp / mọi người */}
      <div className="actions">
        {active && (
          <>
            <input
              type="number"
              min="0"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-label="Số ETH muốn góp"
            />
            <button disabled={busy} onClick={() => onDonate(c.id, amount)}>
              Đóng góp
            </button>
          </>
        )}

        {active && c.mine > 0n && (
          <button className="secondary" disabled={busy} onClick={() => onCancelDonation(c.id)}>
            Rút khoản đã góp ({formatEther(c.mine)} ETH)
          </button>
        )}

        {!c.cancelled && ended && reached && isOwner && !c.withdrawn && (
          <button disabled={busy} onClick={() => onWithdraw(c.id)}>
            Rút tiền
          </button>
        )}

        {((c.cancelled) || (ended && !reached)) && c.mine > 0n && (
          <button disabled={busy} onClick={() => onRefund(c.id)}>
            Nhận hoàn tiền ({formatEther(c.mine)} ETH)
          </button>
        )}

        {!c.cancelled && ended && reached && !isOwner && (
          <span className="hint">Đã đạt mục tiêu, chủ dự án sẽ rút tiền.</span>
        )}
        {!c.cancelled && ended && reached && isOwner && c.withdrawn && (
          <span className="hint">Bạn đã rút tiền của chiến dịch này.</span>
        )}
        {!c.cancelled && ended && !reached && c.mine === 0n && (
          <span className="hint">Không đạt mục tiêu. Người đã góp có thể nhận lại tiền.</span>
        )}
        {c.cancelled && c.mine === 0n && (
          <span className="hint">Chiến dịch đã bị hủy.</span>
        )}
      </div>

      {/* Hàng thao tác của chủ dự án (chỉ khi chiến dịch còn hạn và chưa hủy) */}
      {isOwner && active && (
        <div className="actions owner-actions">
          {editing ? (
            <>
              <button disabled={busy || !draft.title.trim()} onClick={saveEdit}>
                Lưu thay đổi
              </button>
              <button className="secondary" disabled={busy} onClick={() => setEditing(false)}>
                Bỏ qua
              </button>
            </>
          ) : (
            <>
              <button className="secondary" disabled={busy} onClick={startEdit}>
                Sửa
              </button>
              <button className="danger" disabled={busy} onClick={confirmCancel}>
                Hủy chiến dịch
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}

// ============================================================
// ỨNG DỤNG CHÍNH
// ============================================================
export default function App() {
  const [account, setAccount] = useState(null);
  const [contract, setContract] = useState(null);
  const [wrongNetwork, setWrongNetwork] = useState(false);
  const [campaigns, setCampaigns] = useState([]);
  const [notice, setNotice] = useState(null); // { type: "info" | "success" | "error", text }
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  // Đồng hồ đếm ngược, cập nhật mỗi giây
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  // Kết nối với ví và hợp đồng
  const init = useCallback(async () => {
    try {
      const provider = new BrowserProvider(window.ethereum);
      const network = await provider.getNetwork();
      if (Number(network.chainId) !== CHAIN_ID) {
        setWrongNetwork(true);
        return;
      }
      setWrongNetwork(false);

      const signer = await provider.getSigner();
      const address = await signer.getAddress();
      setAccount(address);

      // Địa chỉ hợp đồng trong contract.js phải là một địa chỉ hợp lệ (0x + 40 ký tự)
      if (typeof CONTRACT_ADDRESS !== "string" || !isAddress(CONTRACT_ADDRESS)) {
        setNotice({
          type: "error",
          text: "Địa chỉ hợp đồng trong contract.js chưa đúng. Hãy dán địa chỉ hợp đồng (0x... gồm 42 ký tự, nằm trong dấu ngoặc kép) vào mục address của mạng đang chọn, và kiểm tra ACTIVE.",
        });
        return;
      }

      // Kiểm tra hợp đồng còn tồn tại trên mạng này không
      const code = await provider.getCode(CONTRACT_ADDRESS);
      if (code === "0x") {
        setNotice({
          type: "error",
          text: "Không tìm thấy hợp đồng ở địa chỉ này. Hãy kiểm tra mạng Hardhat đang chạy và triển khai lại hợp đồng.",
        });
        return;
      }
      setContract(new Contract(CONTRACT_ADDRESS, ABI, signer));
    } catch (err) {
      setNotice({ type: "error", text: parseError(err) });
    }
  }, []);

  // Tự kết nối lại nếu ví đã được cấp quyền trước đó, và tải lại trang khi đổi ví / đổi mạng
  useEffect(() => {
    if (!window.ethereum) return;
    window.ethereum.request({ method: "eth_accounts" }).then((accounts) => {
      if (accounts.length > 0) init();
    });
    const reload = () => window.location.reload();
    window.ethereum.on("accountsChanged", reload);
    window.ethereum.on("chainChanged", reload);
    return () => {
      window.ethereum.removeListener("accountsChanged", reload);
      window.ethereum.removeListener("chainChanged", reload);
    };
  }, [init]);

  async function connect() {
    if (!window.ethereum) {
      setNotice({ type: "error", text: "Chưa phát hiện MetaMask. Hãy cài tiện ích MetaMask và mở trang này bằng Chrome/Edge." });
      return;
    }
    try {
      await window.ethereum.request({ method: "eth_requestAccounts" });
      await init();
    } catch (err) {
      setNotice({ type: "error", text: parseError(err) });
    }
  }

  async function switchNetwork() {
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: NETWORK_PARAMS.chainId }],
      });
    } catch (err) {
      if (err.code === 4902) {
        // Mạng chưa có trong MetaMask: thêm mới
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [NETWORK_PARAMS],
        });
      } else {
        setNotice({ type: "error", text: parseError(err) });
      }
    }
  }

  // Đọc danh sách chiến dịch từ hợp đồng (mới nhất lên đầu)
  const loadCampaigns = useCallback(async () => {
    if (!contract || !account) return;
    try {
      const count = Number(await contract.getCampaignCount());
      const ids = Array.from({ length: count }, (_, i) => count - 1 - i);
      const list = await Promise.all(
        ids.map(async (id) => {
          const [c, mine] = await Promise.all([
            contract.getCampaign(id),
            contract.contributions(id, account),
          ]);
          return {
            id,
            owner: c.owner,
            title: c.title,
            description: c.description,
            goal: c.goal,
            deadline: Number(c.deadline),
            raised: c.raised,
            withdrawn: c.withdrawn,
            cancelled: c.cancelled,
            mine,
          };
        }),
      );
      setCampaigns(list);
    } catch (err) {
      setNotice({ type: "error", text: `Không đọc được dữ liệu: ${parseError(err)}` });
    }
  }, [contract, account]);

  // Tải dữ liệu ngay, rồi làm mới mỗi 10 giây
  useEffect(() => {
    loadCampaigns();
    const timer = setInterval(loadCampaigns, 10000);
    return () => clearInterval(timer);
  }, [loadCampaigns]);

  // Gửi một giao dịch: hiển thị trạng thái, đợi xác nhận, rồi làm mới dữ liệu
  async function run(label, action) {
    setBusy(true);
    setNotice({ type: "info", text: `${label}: hãy xác nhận trong MetaMask...` });
    try {
      const tx = await action();
      setNotice({ type: "info", text: `${label}: đang chờ giao dịch được xác nhận...` });
      await tx.wait();
      setNotice({ type: "success", text: `${label}: thành công!` });
      await loadCampaigns();
      return true;
    } catch (err) {
      setNotice({ type: "error", text: `${label}: ${parseError(err)}` });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const createCampaign = (f) =>
    run("Tạo chiến dịch", () =>
      contract.createCampaign(f.title, f.description, parseEther(f.goal), BigInt(f.minutes)),
    );

  const donate = (id, amount) =>
    run("Đóng góp", () => contract.donate(id, { value: parseEther(amount) }));

  const withdraw = (id) => run("Rút tiền", () => contract.withdraw(id));

  const refund = (id) => run("Hoàn tiền", () => contract.refund(id));

  const editCampaign = (id, title, description) =>
    run("Sửa chiến dịch", () => contract.editCampaign(id, title, description));

  const cancelCampaign = (id) => run("Hủy chiến dịch", () => contract.cancelCampaign(id));

  const cancelDonation = (id) => run("Rút khoản đã góp", () => contract.cancelDonation(id));

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>Gây quỹ cộng đồng</h1>
          <p className="sub">DApp trên Ethereum – minh bạch, không qua trung gian</p>
        </div>
        {account ? (
          <span className="chip">Ví: {shorten(account)}</span>
        ) : (
          <button onClick={connect}>Kết nối MetaMask</button>
        )}
      </header>

      {wrongNetwork && (
        <div className="notice error">
          Bạn đang ở sai mạng. Ứng dụng cần mạng <b>{NETWORK_PARAMS.chainName}</b> (Chain ID {CHAIN_ID}).{" "}
          <button className="link" onClick={switchNetwork}>Chuyển mạng</button>
        </div>
      )}

      {notice && <div className={`notice ${notice.type}`}>{notice.text}</div>}

      {!account && !wrongNetwork && (
        <p className="empty">Hãy kết nối MetaMask để xem và tham gia các chiến dịch.</p>
      )}

      {account && contract && (
        <>
          <CreateForm busy={busy} onCreate={createCampaign} />

          <section>
            <div className="list-head">
              <h2>Danh sách chiến dịch ({campaigns.length})</h2>
              <button className="secondary" onClick={loadCampaigns} disabled={busy}>
                Làm mới
              </button>
            </div>
            {campaigns.length === 0 ? (
              <p className="empty">Chưa có chiến dịch nào. Hãy tạo chiến dịch đầu tiên!</p>
            ) : (
              <div className="grid">
                {campaigns.map((c) => (
                  <CampaignCard
                    key={c.id}
                    campaign={c}
                    account={account}
                    now={now}
                    busy={busy}
                    onDonate={donate}
                    onWithdraw={withdraw}
                    onRefund={refund}
                    onEdit={editCampaign}
                    onCancel={cancelCampaign}
                    onCancelDonation={cancelDonation}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}