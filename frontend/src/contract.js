// Địa chỉ hợp đồng Crowdfunding đã triển khai trên mạng Hardhat cục bộ.
// Khi triển khai lên Sepolia, đổi CONTRACT_ADDRESS và CHAIN_ID (11155111) ở đây.
export const CONTRACT_ADDRESS = "0x5FbDB2315678afecb367f032d93F642f64180aa3";

export const CHAIN_ID = 31337;

// Thông tin mạng để MetaMask tự thêm / chuyển mạng
export const NETWORK_PARAMS = {
  chainId: "0x7a69", // 31337 ở dạng hex
  chainName: "Hardhat Local",
  rpcUrls: ["http://127.0.0.1:8545"],
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
};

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
