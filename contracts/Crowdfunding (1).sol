// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/*
 * HỢP ĐỒNG GÂY QUỸ CỘNG ĐỒNG (CROWDFUNDING)
 *
 * Luồng hoạt động:
 *   1. Chủ dự án tạo chiến dịch (mục tiêu, thời hạn).
 *   2. Mọi người đóng góp ETH trong thời hạn.
 *   3. Hết hạn:
 *        - Đạt mục tiêu  -> chủ dự án rút toàn bộ tiền.
 *        - Không đạt     -> mỗi người đóng góp tự rút lại tiền của mình (hoàn tiền).
 *
 * Chức năng bổ sung:
 *   - Sửa chiến dịch: chủ dự án đổi tiêu đề/mô tả khi chiến dịch còn hạn.
 *     (Không cho đổi mục tiêu và thời hạn để bảo vệ người đã đóng góp.)
 *   - Hủy chiến dịch: chủ dự án hủy khi còn hạn, mọi người được hoàn tiền đầy đủ.
 *   - Rút khoản đã góp: người đóng góp rút lại tiền của mình khi chiến dịch còn hạn.
 *
 * Lưu ý khi test: thời hạn tính bằng PHÚT để dễ thử. Khi làm sản phẩm thật
 * có thể đổi thành ngày (days).
 */
contract Crowdfunding {

    // ============================================================
    // PHẦN 1: CẤU TRÚC DỮ LIỆU
    // ============================================================

    // Thông tin của một chiến dịch
    struct Campaign {
        address payable owner;   // ví của chủ dự án
        string title;            // tiêu đề
        string description;      // mô tả
        uint256 goal;            // mục tiêu (đơn vị wei, 1 ETH = 10^18 wei)
        uint256 deadline;        // thời điểm kết thúc (giây, kiểu Unix timestamp)
        uint256 raised;          // tổng tiền đã gom (wei)
        bool withdrawn;          // chủ dự án đã rút tiền chưa
        bool cancelled;          // chiến dịch đã bị chủ dự án hủy chưa
    }

    // Danh sách tất cả chiến dịch. Chỉ số trong mảng chính là id của chiến dịch.
    Campaign[] public campaigns;

    // contributions[id][địa chỉ] = số tiền địa chỉ đó đã góp cho chiến dịch id
    mapping(uint256 => mapping(address => uint256)) public contributions;

    // ============================================================
    // PHẦN 2: SỰ KIỆN (giao diện web sẽ lắng nghe các sự kiện này)
    // ============================================================

    event CampaignCreated(
        uint256 indexed id,
        address indexed owner,
        string title,
        uint256 goal,
        uint256 deadline
    );
    event Donated(uint256 indexed id, address indexed donor, uint256 amount);
    event Withdrawn(uint256 indexed id, address indexed owner, uint256 amount);
    event Refunded(uint256 indexed id, address indexed donor, uint256 amount);
    event CampaignUpdated(uint256 indexed id, string title, string description);
    event CampaignCancelled(uint256 indexed id);
    event DonationCancelled(uint256 indexed id, address indexed donor, uint256 amount);

    // ============================================================
    // PHẦN 3: MODIFIER (kiểm tra điều kiện dùng chung)
    // ============================================================

    // Kiểm tra chiến dịch có tồn tại không
    modifier campaignExists(uint256 _id) {
        require(_id < campaigns.length, "Chien dich khong ton tai");
        _;
    }

    // ============================================================
    // PHẦN 4: TẠO CHIẾN DỊCH
    // ============================================================

    // _goal: mục tiêu tính bằng wei (ví dụ 2 ETH = 2000000000000000000)
    // _durationInMinutes: thời hạn tính bằng phút
    function createCampaign(
        string memory _title,
        string memory _description,
        uint256 _goal,
        uint256 _durationInMinutes
    ) public returns (uint256) {
        require(bytes(_title).length > 0, "Tieu de khong duoc de trong");
        require(_goal > 0, "Muc tieu phai lon hon 0");
        require(_durationInMinutes > 0, "Thoi han phai lon hon 0");

        // block.timestamp = thời gian của khối hiện tại (giây)
        uint256 deadline = block.timestamp + (_durationInMinutes * 1 minutes);

        campaigns.push(
            Campaign({
                owner: payable(msg.sender),   // người gọi hàm là chủ dự án
                title: _title,
                description: _description,
                goal: _goal,
                deadline: deadline,
                raised: 0,
                withdrawn: false,
                cancelled: false
            })
        );

        uint256 id = campaigns.length - 1;
        emit CampaignCreated(id, msg.sender, _title, _goal, deadline);
        return id;
    }

    // ============================================================
    // PHẦN 5: ĐÓNG GÓP
    // ============================================================

    // payable: cho phép hàm nhận ETH. Số ETH gửi kèm nằm trong msg.value.
    function donate(uint256 _id) public payable campaignExists(_id) {
        Campaign storage c = campaigns[_id];

        require(!c.cancelled, "Chien dich da bi huy");
        require(block.timestamp < c.deadline, "Chien dich da het han");
        require(msg.value > 0, "Phai gui so tien lon hon 0");

        c.raised += msg.value;
        contributions[_id][msg.sender] += msg.value;

        emit Donated(_id, msg.sender, msg.value);
    }

    // ============================================================
    // PHẦN 6: CHỦ DỰ ÁN RÚT TIỀN (khi hết hạn và đạt mục tiêu)
    // ============================================================

    function withdraw(uint256 _id) public campaignExists(_id) {
        Campaign storage c = campaigns[_id];

        require(msg.sender == c.owner, "Chi chu chien dich moi duoc rut");
        require(!c.cancelled, "Chien dich da bi huy");
        require(block.timestamp >= c.deadline, "Chien dich chua het han");
        require(c.raised >= c.goal, "Chua dat muc tieu");
        require(!c.withdrawn, "Da rut tien roi");

        // Mẫu an toàn "checks-effects-interactions":
        // 1) kiểm tra điều kiện (require ở trên)
        // 2) cập nhật trạng thái TRƯỚC khi gửi tiền (chống rút nhiều lần / reentrancy)
        // 3) rồi mới gửi tiền
        c.withdrawn = true;
        uint256 amount = c.raised;

        (bool ok, ) = c.owner.call{value: amount}("");
        require(ok, "Rut tien that bai");

        emit Withdrawn(_id, msg.sender, amount);
    }

    // ============================================================
    // PHẦN 7: HOÀN TIỀN (khi hết hạn mà không đạt mục tiêu)
    // ============================================================

    // Mỗi người đóng góp tự gọi hàm này để nhận lại tiền của chính mình
    function refund(uint256 _id) public campaignExists(_id) {
        Campaign storage c = campaigns[_id];

        // Chiến dịch bị hủy: hoàn tiền ngay, không cần chờ hết hạn.
        // Chiến dịch bình thường: phải hết hạn và không đạt mục tiêu.
        if (!c.cancelled) {
            require(block.timestamp >= c.deadline, "Chien dich chua het han");
            require(c.raised < c.goal, "Chien dich da dat muc tieu, khong hoan tien");
        }

        uint256 amount = contributions[_id][msg.sender];
        require(amount > 0, "Ban khong co khoan dong gop nao");

        // Đặt về 0 TRƯỚC khi gửi tiền để không thể nhận hoàn tiền hai lần
        contributions[_id][msg.sender] = 0;

        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        require(ok, "Hoan tien that bai");

        emit Refunded(_id, msg.sender, amount);
    }

    // ============================================================
    // PHẦN 7B: SỬA / HỦY CHIẾN DỊCH, RÚT KHOẢN ĐÃ GÓP
    // ============================================================

    // Chủ dự án sửa tiêu đề và mô tả (chỉ khi chiến dịch còn hạn và chưa bị hủy).
    // Cố ý KHÔNG cho sửa mục tiêu/thời hạn: nếu được đổi sau khi đã có người góp
    // thì chủ dự án có thể hạ mục tiêu để rút tiền, gây bất lợi cho người đóng góp.
    function editCampaign(
        uint256 _id,
        string memory _title,
        string memory _description
    ) public campaignExists(_id) {
        Campaign storage c = campaigns[_id];

        require(msg.sender == c.owner, "Chi chu chien dich moi duoc sua");
        require(!c.cancelled, "Chien dich da bi huy");
        require(block.timestamp < c.deadline, "Chien dich da het han");
        require(bytes(_title).length > 0, "Tieu de khong duoc de trong");

        c.title = _title;
        c.description = _description;

        emit CampaignUpdated(_id, _title, _description);
    }

    // Chủ dự án hủy chiến dịch khi còn hạn. Sau khi hủy, mọi người đóng góp
    // gọi refund() để nhận lại đầy đủ số tiền đã góp.
    function cancelCampaign(uint256 _id) public campaignExists(_id) {
        Campaign storage c = campaigns[_id];

        require(msg.sender == c.owner, "Chi chu chien dich moi duoc huy");
        require(!c.cancelled, "Chien dich da bi huy");
        require(block.timestamp < c.deadline, "Chi huy duoc khi chien dich con han");

        c.cancelled = true;

        emit CampaignCancelled(_id);
    }

    // Người đóng góp rút lại toàn bộ khoản đã góp khi chiến dịch còn hạn.
    // (Chiến dịch đã bị hủy thì dùng refund() thay thế.)
    function cancelDonation(uint256 _id) public campaignExists(_id) {
        Campaign storage c = campaigns[_id];

        require(!c.cancelled, "Chien dich da bi huy, hay dung refund");
        require(block.timestamp < c.deadline, "Chien dich da het han");

        uint256 amount = contributions[_id][msg.sender];
        require(amount > 0, "Ban khong co khoan dong gop nao");

        // Cập nhật trạng thái TRƯỚC khi gửi tiền
        contributions[_id][msg.sender] = 0;
        c.raised -= amount;

        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        require(ok, "Rut khoan dong gop that bai");

        emit DonationCancelled(_id, msg.sender, amount);
    }

    // ============================================================
    // PHẦN 8: CÁC HÀM XEM THÔNG TIN (view: chỉ đọc, không tốn Gas khi gọi trực tiếp)
    // ============================================================

    // Số lượng chiến dịch hiện có
    function getCampaignCount() public view returns (uint256) {
        return campaigns.length;
    }

    // Lấy toàn bộ thông tin một chiến dịch
    function getCampaign(uint256 _id)
        public
        view
        campaignExists(_id)
        returns (
            address owner,
            string memory title,
            string memory description,
            uint256 goal,
            uint256 deadline,
            uint256 raised,
            bool withdrawn,
            bool cancelled
        )
    {
        Campaign storage c = campaigns[_id];
        return (c.owner, c.title, c.description, c.goal, c.deadline, c.raised, c.withdrawn, c.cancelled);
    }

    // Thời gian còn lại (giây). Trả về 0 nếu đã hết hạn.
    function getTimeLeft(uint256 _id) public view campaignExists(_id) returns (uint256) {
        Campaign storage c = campaigns[_id];
        if (block.timestamp >= c.deadline) {
            return 0;
        }
        return c.deadline - block.timestamp;
    }

    // Trạng thái hiện tại của chiến dịch (giao diện dùng để hiển thị)
    function getStatus(uint256 _id) public view campaignExists(_id) returns (string memory) {
        Campaign storage c = campaigns[_id];

        if (c.cancelled) {
            return "Da bi huy - co the hoan tien";
        }
        if (block.timestamp < c.deadline) {
            return "Dang gay quy";
        }
        if (c.raised >= c.goal) {
            if (c.withdrawn) {
                return "Thanh cong - da rut tien";
            }
            return "Thanh cong - cho rut tien";
        }
        return "That bai - co the hoan tien";
    }
}
