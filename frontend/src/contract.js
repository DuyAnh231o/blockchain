// Cấu hình các mạng. Chỉ cần đổi ACTIVE để chuyển mạng cho cả giao diện.
const NETWORKS = {
  // Mạng Hardhat chạy trên máy (npx hardhat node)
  local: {
    address: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
    chainId: 31337,
    params: {
      chainId: "0x7a69", // 31337 ở dạng hex
      chainName: "Hardhat Local",
      rpcUrls: ["http://127.0.0.1:8545"],
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    },
  },
  // Mạng thử nghiệm Sepolia (dán địa chỉ hợp đồng sau khi triển khai)
  sepolia: {
    address: "0xaFcf3F292cb79021f0C2D0b86bF68C09e96f8968",
    chainId: 11155111,
    params: {
      chainId: "0xaa36a7", // 11155111 ở dạng hex
      chainName: "Sepolia",
      // MetaMask đã có sẵn Sepolia nên thường không dùng đến mục này
      rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"],
      nativeCurrency: { name: "Sepolia Ether", symbol: "SepoliaETH", decimals: 18 },
      blockExplorerUrls: ["https://sepolia.etherscan.io"],
    },
  },
};

// Đổi thành "local" khi chạy mạng cục bộ, "sepolia" khi demo trên testnet
const ACTIVE = "sepolia";
export const CONTRACT_ADDRESS = NETWORKS[ACTIVE].address;
export const CHAIN_ID = NETWORKS[ACTIVE].chainId;
export const NETWORK_PARAMS = NETWORKS[ACTIVE].params;

// ABI rút gọn (dạng chữ) chỉ gồm các hàm và sự kiện giao diện cần dùng
export const ABI = [
  "function createCampaign(string _title, string _description, uint256 _goal, uint256 _durationInMinutes) returns (uint256)",
  "function donate(uint256 _id) payable",
  "function withdraw(uint256 _id)",
  "function refund(uint256 _id)",
  "function editCampaign(uint256 _id, string _title, string _description)",
  "function cancelCampaign(uint256 _id)",
  "function cancelDonation(uint256 _id)",
  "function getCampaignCount() view returns (uint256)",
  "function getCampaign(uint256 _id) view returns (address owner, string title, string description, uint256 goal, uint256 deadline, uint256 raised, bool withdrawn, bool cancelled)",
  "function contributions(uint256, address) view returns (uint256)",
  "event CampaignCreated(uint256 indexed id, address indexed owner, string title, uint256 goal, uint256 deadline)",
  "event Donated(uint256 indexed id, address indexed donor, uint256 amount)",
  "event Withdrawn(uint256 indexed id, address indexed owner, uint256 amount)",
  "event Refunded(uint256 indexed id, address indexed donor, uint256 amount)",
  "event CampaignUpdated(uint256 indexed id, string title, string description)",
  "event CampaignCancelled(uint256 indexed id)",
  "event DonationCancelled(uint256 indexed id, address indexed donor, uint256 amount)",
];
