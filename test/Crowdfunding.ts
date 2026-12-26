import { expect } from "chai";
import { network } from "hardhat";

// Tạo một mạng Ethereum giả lập cục bộ để chạy test (miễn phí, rất nhanh)
const { ethers, networkHelpers } = await network.create();

describe("Crowdfunding", function () {
  // Thông số chiến dịch dùng chung cho các test
  const TITLE = "Quy sach";
  const DESCRIPTION = "Mua sach cho tre em";
  const GOAL = ethers.parseEther("2"); // mục tiêu 2 ETH
  const DURATION_MINUTES = 2; // thời hạn 2 phút
  const DURATION_SECONDS = DURATION_MINUTES * 60;

  // Fixture: triển khai hợp đồng một lần rồi "chụp snapshot".
  // Mỗi test bắt đầu lại từ trạng thái sạch này nên các test không ảnh hưởng nhau.
  async function deployFixture() {
    const [owner, donor1, donor2, stranger] = await ethers.getSigners();
    const crowd = await ethers.deployContract("Crowdfunding");
    return { crowd, owner, donor1, donor2, stranger };
  }

  // Fixture: đã có sẵn chiến dịch id = 0 do owner tạo
  async function campaignFixture() {
    const base = await deployFixture();
    await base.crowd.createCampaign(TITLE, DESCRIPTION, GOAL, DURATION_MINUTES);
    return base;
  }

  // Quyên góp đủ 2 ETH (mỗi người 1 ETH) để chiến dịch đạt mục tiêu
  async function fundToGoal(crowd: any, donor1: any, donor2: any) {
    await crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") });
    await crowd.connect(donor2).donate(0, { value: ethers.parseEther("1") });
  }

  // ============================================================
  // 1. TẠO CHIẾN DỊCH
  // ============================================================
  describe("createCampaign", function () {
    it("Tao chien dich thanh cong va luu dung thong tin", async function () {
      const { crowd, owner } = await networkHelpers.loadFixture(deployFixture);

      await expect(crowd.createCampaign(TITLE, DESCRIPTION, GOAL, DURATION_MINUTES))
        .to.emit(crowd, "CampaignCreated");

      expect(await crowd.getCampaignCount()).to.equal(1n);

      const c = await crowd.getCampaign(0);
      expect(c.owner).to.equal(owner.address);
      expect(c.title).to.equal(TITLE);
      expect(c.description).to.equal(DESCRIPTION);
      expect(c.goal).to.equal(GOAL);
      expect(c.raised).to.equal(0n);
      expect(c.withdrawn).to.equal(false);
    });

    it("Tu choi khi tieu de rong", async function () {
      const { crowd } = await networkHelpers.loadFixture(deployFixture);
      await expect(
        crowd.createCampaign("", DESCRIPTION, GOAL, DURATION_MINUTES),
      ).to.be.revertedWith("Tieu de khong duoc de trong");
    });

    it("Tu choi khi muc tieu bang 0", async function () {
      const { crowd } = await networkHelpers.loadFixture(deployFixture);
      await expect(
        crowd.createCampaign(TITLE, DESCRIPTION, 0, DURATION_MINUTES),
      ).to.be.revertedWith("Muc tieu phai lon hon 0");
    });

    it("Tu choi khi thoi han bang 0", async function () {
      const { crowd } = await networkHelpers.loadFixture(deployFixture);
      await expect(
        crowd.createCampaign(TITLE, DESCRIPTION, GOAL, 0),
      ).to.be.revertedWith("Thoi han phai lon hon 0");
    });
  });

  // ============================================================
  // 2. ĐÓNG GÓP
  // ============================================================
  describe("donate", function () {
    it("Dong gop thanh cong, cap nhat so tien va phat su kien", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      const amount = ethers.parseEther("1");

      await expect(crowd.connect(donor1).donate(0, { value: amount }))
        .to.emit(crowd, "Donated")
        .withArgs(0, donor1.address, amount);

      const c = await crowd.getCampaign(0);
      expect(c.raised).to.equal(amount);
      expect(await crowd.contributions(0, donor1.address)).to.equal(amount);

      // Tien nam trong hop dong
      const crowdAddress = await crowd.getAddress();
      expect(await ethers.provider.getBalance(crowdAddress)).to.equal(amount);
    });

    it("Cong don khi cung mot nguoi gop nhieu lan", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      await crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") });
      await crowd.connect(donor1).donate(0, { value: ethers.parseEther("0.5") });

      expect(await crowd.contributions(0, donor1.address)).to.equal(
        ethers.parseEther("1.5"),
      );
    });

    it("Tu choi khi gui 0 ETH", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      await expect(
        crowd.connect(donor1).donate(0, { value: 0 }),
      ).to.be.revertedWith("Phai gui so tien lon hon 0");
    });

    it("Tu choi khi chien dich khong ton tai", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      await expect(
        crowd.connect(donor1).donate(99, { value: ethers.parseEther("1") }),
      ).to.be.revertedWith("Chien dich khong ton tai");
    });

    it("Tu choi khi chien dich da het han", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      await expect(
        crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") }),
      ).to.be.revertedWith("Chien dich da het han");
    });
  });

  // ============================================================
  // 3. RÚT TIỀN (chủ dự án)
  // ============================================================
  describe("withdraw", function () {
    it("Chu du an rut duoc tien khi het han va dat muc tieu", async function () {
      const { crowd, owner, donor1, donor2 } =
        await networkHelpers.loadFixture(campaignFixture);
      await fundToGoal(crowd, donor1, donor2);
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      const before = await ethers.provider.getBalance(owner.address);
      await expect(crowd.withdraw(0)).to.emit(crowd, "Withdrawn");
      const after = await ethers.provider.getBalance(owner.address);

      // Owner nhan ~2 ETH (tru mot it phi Gas nen so sanh voi 1.99)
      expect(after - before).to.be.greaterThan(ethers.parseEther("1.99"));

      // Hop dong da het tien, va ghi nhan da rut
      const crowdAddress = await crowd.getAddress();
      expect(await ethers.provider.getBalance(crowdAddress)).to.equal(0n);
      expect((await crowd.getCampaign(0)).withdrawn).to.equal(true);
    });

    it("Tu choi khi khong phai chu du an", async function () {
      const { crowd, donor1, donor2, stranger } =
        await networkHelpers.loadFixture(campaignFixture);
      await fundToGoal(crowd, donor1, donor2);
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      await expect(crowd.connect(stranger).withdraw(0)).to.be.revertedWith(
        "Chi chu chien dich moi duoc rut",
      );
    });

    it("Tu choi khi chua het han", async function () {
      const { crowd, donor1, donor2 } =
        await networkHelpers.loadFixture(campaignFixture);
      await fundToGoal(crowd, donor1, donor2);

      await expect(crowd.withdraw(0)).to.be.revertedWith(
        "Chien dich chua het han",
      );
    });

    it("Tu choi khi chua dat muc tieu", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      await crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") });
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      await expect(crowd.withdraw(0)).to.be.revertedWith("Chua dat muc tieu");
    });

    it("Tu choi khi rut lan thu hai", async function () {
      const { crowd, donor1, donor2 } =
        await networkHelpers.loadFixture(campaignFixture);
      await fundToGoal(crowd, donor1, donor2);
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      await crowd.withdraw(0);
      await expect(crowd.withdraw(0)).to.be.revertedWith("Da rut tien roi");
    });
  });

  // ============================================================
  // 4. HOÀN TIỀN (người đóng góp)
  // ============================================================
  describe("refund", function () {
    it("Hoan tien thanh cong khi het han va khong dat muc tieu", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      const amount = ethers.parseEther("1");
      await crowd.connect(donor1).donate(0, { value: amount });
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      const before = await ethers.provider.getBalance(donor1.address);
      await expect(crowd.connect(donor1).refund(0))
        .to.emit(crowd, "Refunded")
        .withArgs(0, donor1.address, amount);
      const after = await ethers.provider.getBalance(donor1.address);

      // Nhan lai ~1 ETH (tru mot it phi Gas)
      expect(after - before).to.be.greaterThan(ethers.parseEther("0.99"));
      expect(await crowd.contributions(0, donor1.address)).to.equal(0n);
    });

    it("Tu choi khi hoan tien lan thu hai", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      await crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") });
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      await crowd.connect(donor1).refund(0);
      await expect(crowd.connect(donor1).refund(0)).to.be.revertedWith(
        "Ban khong co khoan dong gop nao",
      );
    });

    it("Tu choi khi khong co khoan dong gop", async function () {
      const { crowd, donor1, stranger } =
        await networkHelpers.loadFixture(campaignFixture);
      await crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") });
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      await expect(crowd.connect(stranger).refund(0)).to.be.revertedWith(
        "Ban khong co khoan dong gop nao",
      );
    });

    it("Tu choi khi chua het han", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      await crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") });

      await expect(crowd.connect(donor1).refund(0)).to.be.revertedWith(
        "Chien dich chua het han",
      );
    });

    it("Tu choi khi chien dich da dat muc tieu", async function () {
      const { crowd, donor1, donor2 } =
        await networkHelpers.loadFixture(campaignFixture);
      await fundToGoal(crowd, donor1, donor2);
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      await expect(crowd.connect(donor1).refund(0)).to.be.revertedWith(
        "Chien dich da dat muc tieu, khong hoan tien",
      );
    });
  });

  // ============================================================
  // 5. TRẠNG THÁI VÀ THỜI GIAN CÒN LẠI
  // ============================================================
  describe("getStatus / getTimeLeft", function () {
    it("Dang gay quy khi con han, thoi gian con lai > 0", async function () {
      const { crowd } = await networkHelpers.loadFixture(campaignFixture);
      expect(await crowd.getStatus(0)).to.equal("Dang gay quy");
      expect(await crowd.getTimeLeft(0)).to.be.greaterThan(0n);
    });

    it("That bai khi het han ma khong dat muc tieu", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      await crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") });
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      expect(await crowd.getStatus(0)).to.equal("That bai - co the hoan tien");
      expect(await crowd.getTimeLeft(0)).to.equal(0n);
    });

    it("Thanh cong (cho rut), sau do da rut tien", async function () {
      const { crowd, donor1, donor2 } =
        await networkHelpers.loadFixture(campaignFixture);
      await fundToGoal(crowd, donor1, donor2);
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      expect(await crowd.getStatus(0)).to.equal("Thanh cong - cho rut tien");

      await crowd.withdraw(0);
      expect(await crowd.getStatus(0)).to.equal("Thanh cong - da rut tien");
    });
  });

  // ============================================================
  // 6. SỬA CHIẾN DỊCH
  // ============================================================
  describe("editCampaign", function () {
    it("Chu du an sua duoc tieu de va mo ta, phat su kien", async function () {
      const { crowd } = await networkHelpers.loadFixture(campaignFixture);

      await expect(crowd.editCampaign(0, "Tieu de moi", "Mo ta moi"))
        .to.emit(crowd, "CampaignUpdated")
        .withArgs(0, "Tieu de moi", "Mo ta moi");

      const c = await crowd.getCampaign(0);
      expect(c.title).to.equal("Tieu de moi");
      expect(c.description).to.equal("Mo ta moi");
      // Muc tieu khong bi thay doi
      expect(c.goal).to.equal(GOAL);
    });

    it("Tu choi khi khong phai chu du an", async function () {
      const { crowd, stranger } = await networkHelpers.loadFixture(campaignFixture);
      await expect(
        crowd.connect(stranger).editCampaign(0, "Hack", "Hack"),
      ).to.be.revertedWith("Chi chu chien dich moi duoc sua");
    });

    it("Tu choi khi tieu de rong", async function () {
      const { crowd } = await networkHelpers.loadFixture(campaignFixture);
      await expect(crowd.editCampaign(0, "", "Mo ta")).to.be.revertedWith(
        "Tieu de khong duoc de trong"
        ,
      );
    });

    it("Tu choi khi chien dich da het han", async function () {
      const { crowd } = await networkHelpers.loadFixture(campaignFixture);
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      await expect(crowd.editCampaign(0, "Moi", "Moi")).to.be.revertedWith(
        "Chien dich da het han",
      );
    });

    it("Tu choi khi chien dich da bi huy", async function () {
      const { crowd } = await networkHelpers.loadFixture(campaignFixture);
      await crowd.cancelCampaign(0);

      await expect(crowd.editCampaign(0, "Moi", "Moi")).to.be.revertedWith(
        "Chien dich da bi huy",
      );
    });
  });

  // ============================================================
  // 7. HỦY CHIẾN DỊCH
  // ============================================================
  describe("cancelCampaign", function () {
    it("Chu du an huy duoc chien dich, phat su kien va doi trang thai", async function () {
      const { crowd } = await networkHelpers.loadFixture(campaignFixture);

      expect((await crowd.getCampaign(0)).cancelled).to.equal(false);

      await expect(crowd.cancelCampaign(0))
        .to.emit(crowd, "CampaignCancelled")
        .withArgs(0);

      expect((await crowd.getCampaign(0)).cancelled).to.equal(true);
      expect(await crowd.getStatus(0)).to.equal("Da bi huy - co the hoan tien");
    });

    it("Tu choi khi khong phai chu du an", async function () {
      const { crowd, stranger } = await networkHelpers.loadFixture(campaignFixture);
      await expect(crowd.connect(stranger).cancelCampaign(0)).to.be.revertedWith(
        "Chi chu chien dich moi duoc huy",
      );
    });

    it("Tu choi khi chien dich da het han", async function () {
      const { crowd } = await networkHelpers.loadFixture(campaignFixture);
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      await expect(crowd.cancelCampaign(0)).to.be.revertedWith(
        "Chi huy duoc khi chien dich con han",
      );
    });

    it("Tu choi khi huy lan thu hai", async function () {
      const { crowd } = await networkHelpers.loadFixture(campaignFixture);
      await crowd.cancelCampaign(0);

      await expect(crowd.cancelCampaign(0)).to.be.revertedWith(
        "Chien dich da bi huy",
      );
    });

    it("Khong cho dong gop sau khi chien dich bi huy", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      await crowd.cancelCampaign(0);

      await expect(
        crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") }),
      ).to.be.revertedWith("Chien dich da bi huy");
    });

    it("Khong cho rut tien sau khi huy, du da dat muc tieu", async function () {
      const { crowd, donor1, donor2 } =
        await networkHelpers.loadFixture(campaignFixture);
      await fundToGoal(crowd, donor1, donor2);
      await crowd.cancelCampaign(0);
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      await expect(crowd.withdraw(0)).to.be.revertedWith("Chien dich da bi huy");
    });

    it("Nguoi dong gop duoc hoan tien day du ngay sau khi huy", async function () {
      const { crowd, donor1, donor2 } =
        await networkHelpers.loadFixture(campaignFixture);
      await fundToGoal(crowd, donor1, donor2); // da dat muc tieu
      await crowd.cancelCampaign(0); // huy khi con han

      // Hoan tien ngay, khong can cho het han, du da dat muc tieu
      const before = await ethers.provider.getBalance(donor1.address);
      await expect(crowd.connect(donor1).refund(0)).to.emit(crowd, "Refunded");
      const after = await ethers.provider.getBalance(donor1.address);
      expect(after - before).to.be.greaterThan(ethers.parseEther("0.99"));

      await crowd.connect(donor2).refund(0);

      // Hop dong da tra het tien
      const crowdAddress = await crowd.getAddress();
      expect(await ethers.provider.getBalance(crowdAddress)).to.equal(0n);
    });
  });

  // ============================================================
  // 8. RÚT KHOẢN ĐÃ GÓP (khi chiến dịch còn hạn)
  // ============================================================
  describe("cancelDonation", function () {
    it("Nguoi dong gop rut lai khoan da gop khi con han", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      const amount = ethers.parseEther("1");
      await crowd.connect(donor1).donate(0, { value: amount });

      const before = await ethers.provider.getBalance(donor1.address);
      await expect(crowd.connect(donor1).cancelDonation(0))
        .to.emit(crowd, "DonationCancelled")
        .withArgs(0, donor1.address, amount);
      const after = await ethers.provider.getBalance(donor1.address);

      expect(after - before).to.be.greaterThan(ethers.parseEther("0.99"));
      expect(await crowd.contributions(0, donor1.address)).to.equal(0n);
      expect((await crowd.getCampaign(0)).raised).to.equal(0n);
    });

    it("Khong anh huong khoan dong gop cua nguoi khac", async function () {
      const { crowd, donor1, donor2 } =
        await networkHelpers.loadFixture(campaignFixture);
      await crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") });
      await crowd.connect(donor2).donate(0, { value: ethers.parseEther("0.5") });

      await crowd.connect(donor1).cancelDonation(0);

      expect(await crowd.contributions(0, donor2.address)).to.equal(
        ethers.parseEther("0.5"),
      );
      expect((await crowd.getCampaign(0)).raised).to.equal(
        ethers.parseEther("0.5"),
      );
    });

    it("Tu choi khi khong co khoan dong gop", async function () {
      const { crowd, stranger } = await networkHelpers.loadFixture(campaignFixture);
      await expect(crowd.connect(stranger).cancelDonation(0)).to.be.revertedWith(
        "Ban khong co khoan dong gop nao",
      );
    });

    it("Tu choi khi chien dich da het han", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      await crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") });
      await networkHelpers.time.increase(DURATION_SECONDS + 1);

      await expect(crowd.connect(donor1).cancelDonation(0)).to.be.revertedWith(
        "Chien dich da het han",
      );
    });

    it("Tu choi khi chien dich da bi huy (dung refund)", async function () {
      const { crowd, donor1 } = await networkHelpers.loadFixture(campaignFixture);
      await crowd.connect(donor1).donate(0, { value: ethers.parseEther("1") });
      await crowd.cancelCampaign(0);

      await expect(crowd.connect(donor1).cancelDonation(0)).to.be.revertedWith(
        "Chien dich da bi huy, hay dung refund",
      );
    });
  });
});
