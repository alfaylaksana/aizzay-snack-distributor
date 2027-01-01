
// BANDINGKAN DUA KODE PRODUK TANPA MEMPEDULIKAN SPASI DI DEPAN/BELAKANG ("MSP " dianggap sama dengan "MSP")
function samaKode(a, b){
    return String(a || "").trim() === String(b || "").trim();
}

// LAPORAN - GABUNGAN DARI KAS, TOKO, BELANJA, PACKING
// Modul ini hanya MEMBACA data dari modul lain, tidak menulis apa pun.

// SET BULAN DEFAULT = BULAN BERJALAN
// URUTAN RINCIAN PER JENIS DI LAPORAN (harus sama dengan daftar di belanja.js; jenis lain tampil di bawahnya)
const URUTAN_RINCIAN = {
    plastik: ["Plastik 13x25x0,10", "Standing pouch 12x20", "Standing pouch 10x17,5", "Standing pouch 9x15"],
    bbm: ["Pertalite", "Pertamax"]
};

let inputBulan = document.getElementById("bulanLaporan");
if(inputBulan){
    let sekarang = new Date();
    inputBulan.value =
        sekarang.getFullYear() + "-" + String(sekarang.getMonth() + 1).padStart(2, "0");
}

muatLaporan();


function muatLaporan(){
    tampilLabaRugi();
    tampilPemakaianKoin();
    tampilPenjualanToko();
    tampilRekapStok();
}


// AMBIL {tahun, bulan} DARI INPUT month (format "YYYY-MM")
function ambilPeriodeTerpilih(){
    let nilai = document.getElementById("bulanLaporan").value;
    if(!nilai) return null;
    let [tahun, bulan] = nilai.split("-").map(Number);
    return { tahun: tahun, bulan: bulan }; // bulan 1-12
}

function tanggalMasukPeriode(tanggalStr, periode){
    if(!tanggalStr || !periode) return false;
    let d = new Date(tanggalStr);
    return (d.getFullYear() === periode.tahun) && (d.getMonth() + 1 === periode.bulan);
}


// ================== PEMAKAIAN KOIN SHOPEE ==================
// Membaca entri Kas berdompet "koin" (tidak menulis apa pun). Koin dipakai dipisah Usaha/Pribadi lewat
// pasangan entri "Bonus Koin" (satu nota Belanja / satu transaksi Pakai Koin), supaya Bonus Koin di Laba/Rugi
// (hanya usaha, per bulan kalender) bisa dicocokkan dengan total pemakaian di sini.

function siapkanKartuKoinLaporan(){

    let kartu = document.getElementById("kartuKoinLaporan");
    if(kartu) return kartu;

    let isi = document.getElementById("laporanLabaRugi");
    if(!isi) return null;

    let induk = isi.closest(".card");
    if(!induk) return null;

    kartu = document.createElement("div");
    kartu.className = "card";
    kartu.id = "kartuKoinLaporan";
    kartu.innerHTML = `<h3>🪙 Pemakaian Koin Shopee</h3><div id="laporanKoin"></div>`;

    induk.insertAdjacentElement("afterend", kartu);

    return kartu;

}


// RINGKAS SATU RENTANG TANGGAL (string YYYY-MM-DD, batas awal dan akhir ikut dihitung)
function ringkasKoin(kas, dari, sampai){

    let hasil = { masuk: 0, usaha: 0, pribadi: 0, lain: 0, dipakai: 0 };

    kas.forEach(t=>{

        if(t.kas !== "koin" || t.catatan === "Koreksi Koin") return;
        if(!t.tanggal || t.tanggal < dari || t.tanggal > sampai) return;

        let n = Number(t.nominal || 0);

        if(t.jenis === "masuk"){
            hasil.masuk += n;
            return;
        }

        hasil.dipakai += n;

        // Cari pasangan "Bonus Koin" (masuk di Kas Usaha/Pribadi) untuk tahu koin dipakai di dompet mana
        let pasangan = null;

        if(t.sumber === "belanja-koin" && t.sumberId){
            pasangan = kas.find(x => x.sumber === "belanja-koin" && x.sumberId === t.sumberId && x.kas !== "koin" && x.jenis === "masuk");
        } else if(t.transferId){
            pasangan = kas.find(x => x.transferId === t.transferId && x.kas !== "koin" && x.jenis === "masuk");
        }

        if(pasangan && pasangan.kas === "usaha") hasil.usaha += n;
        else if(pasangan && pasangan.kas === "pribadi") hasil.pribadi += n;
        else hasil.lain += n;

    });

    return hasil;

}


function tampilPemakaianKoin(){

    let kartu = siapkanKartuKoinLaporan();
    if(!kartu) return;

    let area = document.getElementById("laporanKoin");
    let periode = ambilPeriodeTerpilih();

    let kas = JSON.parse(localStorage.getItem("kasAizzay")) || [];

    // Kartu disembunyikan kalau belum pernah ada catatan koin
    if(!periode || !kas.some(t => t.kas === "koin")){
        kartu.style.display = "none";
        return;
    }

    kartu.style.display = "";

    let dua = n => String(n).padStart(2, "0");
    let namaBulan = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];

    // Bulan kalender
    let akhirHariBulan = new Date(periode.tahun, periode.bulan, 0).getDate();
    let awalBulan = periode.tahun + "-" + dua(periode.bulan) + "-01";
    let akhirBulan = periode.tahun + "-" + dua(periode.bulan) + "-" + dua(akhirHariBulan);

    // Siklus tagihan yang BERAKHIR di bulan ini: tanggal 21 bulan sebelumnya s.d. tanggal 20 bulan ini
    let tahunAwal = periode.bulan === 1 ? periode.tahun - 1 : periode.tahun;
    let bulanAwal = periode.bulan === 1 ? 12 : periode.bulan - 1;
    let awalSiklus = tahunAwal + "-" + dua(bulanAwal) + "-21";
    let akhirSiklus = periode.tahun + "-" + dua(periode.bulan) + "-20";
    let labelSiklus = "21 " + namaBulan[bulanAwal - 1] + (tahunAwal !== periode.tahun ? " " + tahunAwal : "") +
                      " - 20 " + namaBulan[periode.bulan - 1] + " " + periode.tahun;

    let bulan = ringkasKoin(kas, awalBulan, akhirBulan);
    let siklus = ringkasKoin(kas, awalSiklus, akhirSiklus);

    // Saldo koin sampai akhir bulan (termasuk koreksi saldo)
    let saldo = kas
        .filter(t => t.kas === "koin" && t.tanggal && t.tanggal <= akhirBulan)
        .reduce((j, t)=> j + (t.jenis === "masuk" ? 1 : -1) * Number(t.nominal || 0), 0);

    let fmt = n => n.toLocaleString("id-ID");

    let blok = (judul, r)=> `
        <div style="font-weight:bold;margin:8px 0 2px;">${judul}</div>
        <div class="baris-rincian"><span>Koin masuk</span><span>${fmt(r.masuk)}</span></div>
        <div class="baris-rincian"><span>Dipakai - Usaha</span><span>${fmt(r.usaha)}</span></div>
        <div class="baris-rincian"><span>Dipakai - Pribadi</span><span>${fmt(r.pribadi)}</span></div>
        ${r.lain > 0 ? `<div class="baris-rincian"><span>Dipakai - tidak terpisah</span><span>${fmt(r.lain)}</span></div>` : ""}
        <div class="baris-rincian" style="font-weight:bold;"><span>Total dipakai</span><span>${fmt(r.dipakai)}</span></div>
    `;

    area.innerHTML =
        blok("Bulan kalender (" + namaBulanPanjang(periode) + ")", bulan) +
        blok("Siklus tagihan (" + labelSiklus + ")", siklus) +
        `<div class="baris-rincian" style="margin-top:8px;"><span>Saldo koin akhir ${namaBulanPanjang(periode)}</span><span>${fmt(saldo)}</span></div>
         <p style="font-size:11px;color:#888;margin-top:6px;">Dipakai - Usaha = Bonus Koin di Laba/Rugi bulan kalender. 1 koin dihitung Rp1. Koreksi saldo tidak dihitung sebagai masuk/dipakai.</p>`;

}


function namaBulanPanjang(periode){
    let nama = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
    return nama[periode.bulan - 1] + " " + periode.tahun;
}


// ================== LABA / RUGI (DARI KAS USAHA) ==================

function ambilKategoriBelanja(sumberId){
    let belanja = JSON.parse(localStorage.getItem("belanjaAizzay")) || [];
    let rec = belanja.find(b => b.id === sumberId);
    return rec ? (rec.kategori || "snack") : "lainnya";
}

function kunciNama(nama){
    return String(nama || "").trim().replace(/\s+/g, " ").toLowerCase();
}


// PECAH NOMINAL ENTRI KAS BELANJA KE TIAP ITEM DI NOTANYA (sebanding dengan subtotal item)
// Hasilnya selalu berjumlah persis sama dengan nominal entri Kas.
function pecahNominalBelanjaPerItem(sumberId, nominal){

    let belanja = JSON.parse(localStorage.getItem("belanjaAizzay")) || [];
    let rec = belanja.find(b => b.id === sumberId);

    let items = [];

    if(rec){
        if(Array.isArray(rec.items)){
            items = rec.items;
        } else if(rec.kode){
            items = [{ nama: rec.nama, subtotal: rec.total }];
        }
    }

    if(items.length === 0){
        return [{ nama: "(tanpa rincian)", nominal: nominal }];
    }

    let subtotal = items.map(it => Number(it.subtotal) || (Number(it.jumlahBal || 0) * Number(it.hargaPerBal || 0)) || 0);
    let total = subtotal.reduce((s, x)=> s + x, 0);

    if(total <= 0){
        return [{ nama: String(items[0].nama || "").trim() || "(tanpa nama)", nominal: nominal }];
    }

    let bagian = subtotal.map(x => Math.round(nominal * x / total));

    // Selisih pembulatan dimasukkan ke item terbesar supaya jumlahnya pas
    let selisih = nominal - bagian.reduce((s, x)=> s + x, 0);
    if(selisih !== 0){
        let idxTerbesar = subtotal.indexOf(Math.max(...subtotal));
        bagian[idxTerbesar] += selisih;
    }

    return items.map((it, i)=>({
        nama: String(it.nama || "").trim() || "(tanpa nama)",
        nominal: bagian[i]
    }));

}


// SUSUN BARIS RINCIAN PER JENIS (untuk kategori plastik / bbm)
function htmlRincianJenis(kategori, rincianJenis){

    let daftar = rincianJenis[kategori] || {};
    let urutan = URUTAN_RINCIAN[kategori] || [];

    let semua = Object.keys(daftar).map(k => daftar[k]).filter(x => x.nominal !== 0);

    let indeksUrutan = (nama)=> {
        let i = urutan.findIndex(u => kunciNama(u) === kunciNama(nama));
        return i === -1 ? 999 : i;
    };

    semua.sort((a, b)=> {
        let ia = indeksUrutan(a.nama), ib = indeksUrutan(b.nama);
        if(ia !== ib) return ia - ib;
        return b.nominal - a.nominal;
    });

    return semua.map(x =>
        `<div class="baris-rincian" style="padding-left:18px;font-size:13px;color:#777;"><span>• ${x.nama}</span><span>Rp ${x.nominal.toLocaleString("id-ID")}</span></div>`
    ).join("");

}


// PENYUSUTAN ASET UNTUK SATU BULAN LAPORAN
// Dari entri Kas kategori "aset" (dompet usaha maupun pribadi) yang sudah diatur umur pakai & porsi usahanya.
// Berjalan mulai bulan pembelian selama umurBulan bulan. Tidak mengubah saldo Kas.
function hitungPenyusutanBulan(kas, periode){

    if(!periode) return 0;

    let indeksLaporan = periode.tahun * 12 + (periode.bulan - 1);
    let total = 0;

    kas.forEach(t=>{

        if(t.kategori !== "aset" || !t.tanggal) return;

        let umur = Number(t.umurBulan);
        if(!(umur > 0) || t.porsiUsaha === undefined || t.porsiUsaha === null) return;

        let d = new Date(t.tanggal);
        let indeksBeli = d.getFullYear() * 12 + d.getMonth();
        let selisih = indeksLaporan - indeksBeli;

        if(selisih < 0 || selisih >= umur) return;

        let porsi = Math.min(Math.max(Number(t.porsiUsaha), 0), 100);
        total += Math.round((Number(t.nominal || 0) / umur) * (porsi / 100));

    });

    return total;

}


function tampilLabaRugi(){

    let area = document.getElementById("laporanLabaRugi");
    if(!area) return;

    let periode = ambilPeriodeTerpilih();
    let kas = JSON.parse(localStorage.getItem("kasAizzay")) || [];

    // Cuma Kas Usaha, dan bukan transfer internal (transfer bukan laba/rugi riil)
    let dataPeriode = kas.filter(t =>
        t.kas === "usaha" &&
        t.sumber !== "transfer" &&
        tanggalMasukPeriode(t.tanggal, periode)
    );

    let totalMasuk = 0;
    let totalKeluar = 0;

    let rincianMasuk = {}; // { toko: x, manual: x }
    let rincianKeluar = { snack: 0, plastik: 0, sambal: 0, bbm: 0, lainlain: 0, "packing-upah": 0, bunga: 0, penyusutan: 0, manual: 0, lainnya: 0 };

    // Di luar laba/rugi: pinjaman masuk, beli aset, cicilan pokok (bukan pemasukan/beban)
    let luarLabaRugi = { pinjaman: 0, aset: 0, pokok: 0 };

    // Rincian per jenis barang untuk kategori Plastik dan BBM: { plastik: { kunciNama: {nama, nominal} }, bbm: {...} }
    let rincianJenis = { plastik: {}, bbm: {} };

    dataPeriode.forEach(t=>{

        let nominal = Number(t.nominal || 0);

        if(t.kategori === "pinjaman"){
            luarLabaRugi.pinjaman += nominal;
            return;
        }
        if(t.kategori === "aset"){
            luarLabaRugi.aset += nominal;
            return;
        }
        if(t.kategori === "cicilan-pokok"){
            luarLabaRugi.pokok += nominal;
            return;
        }
        if(t.kategori === "cicilan"){
            // total cicilan dipecah: pokok di luar laba/rugi, bunga jadi pengeluaran
            let bunga = Math.min(Math.max(Number(t.bunga || 0), 0), nominal);
            luarLabaRugi.pokok += nominal - bunga;
            totalKeluar += bunga;
            rincianKeluar.bunga += bunga;
            return;
        }

        if(t.jenis === "masuk"){

            totalMasuk += nominal;

            let sumber = t.sumber || "manual";
            rincianMasuk[sumber] = (rincianMasuk[sumber] || 0) + nominal;

        } else {

            totalKeluar += nominal;

            if(t.kategori === "cicilan-bunga"){
                rincianKeluar.bunga += nominal;
            } else if(t.sumber === "belanja"){
                let kategori = ambilKategoriBelanja(t.sumberId);
                rincianKeluar[kategori] = (rincianKeluar[kategori] || 0) + nominal;

                if(kategori === "plastik" || kategori === "bbm"){

                    pecahNominalBelanjaPerItem(t.sumberId, nominal).forEach(p=>{

                        let kunci = kunciNama(p.nama);
                        let kanonik = (URUTAN_RINCIAN[kategori] || []).find(u => kunciNama(u) === kunci);

                        if(!rincianJenis[kategori][kunci]){
                            rincianJenis[kategori][kunci] = { nama: kanonik || p.nama, nominal: 0 };
                        }

                        rincianJenis[kategori][kunci].nominal += p.nominal;

                    });

                }
            } else if(t.sumber === "packing-upah"){
                rincianKeluar["packing-upah"] += nominal;
            } else if(t.sumber === "manual" || !t.sumber){
                rincianKeluar.manual += nominal;
            } else {
                rincianKeluar.lainnya += nominal;
            }

        }

    });

    // BEBAN PENYUSUTAN ASET (bukan uang keluar, jadi hanya masuk hitungan laba/rugi)
    rincianKeluar.penyusutan = hitungPenyusutanBulan(kas, periode);
    totalKeluar += rincianKeluar.penyusutan;

    let labaRugi = totalMasuk - totalKeluar;

    // Sub-poin Plastik & BBM: kalau ada, angka di baris judul disembunyikan (supaya tidak terkesan dobel)
    let subPlastik = htmlRincianJenis("plastik", rincianJenis);
    let subBbm = htmlRincianJenis("bbm", rincianJenis);

    let htmlRincianKeluar = `
        <div class="baris-rincian"><span>🍿 Belanja Snack Bal-an</span><span>Rp ${rincianKeluar.snack.toLocaleString("id-ID")}</span></div>
        <div class="baris-rincian"><span>🛍️ Belanja Plastik Packing</span><span>${subPlastik ? "" : "Rp " + rincianKeluar.plastik.toLocaleString("id-ID")}</span></div>
        ${subPlastik}
        <div class="baris-rincian"><span>🌶️ Belanja Sambal Saset</span><span>Rp ${rincianKeluar.sambal.toLocaleString("id-ID")}</span></div>
        <div class="baris-rincian"><span>⛽ Belanja BBM</span><span>${subBbm ? "" : "Rp " + rincianKeluar.bbm.toLocaleString("id-ID")}</span></div>
        ${subBbm}
        <div class="baris-rincian"><span>🔧 Belanja Lain-lain</span><span>Rp ${rincianKeluar.lainlain.toLocaleString("id-ID")}</span></div>
        <div class="baris-rincian"><span>👷 Upah Packing</span><span>Rp ${rincianKeluar["packing-upah"].toLocaleString("id-ID")}</span></div>
        ${rincianKeluar.bunga > 0 ? `<div class="baris-rincian"><span>🏦 Bunga / Biaya Pinjaman</span><span>Rp ${rincianKeluar.bunga.toLocaleString("id-ID")}</span></div>` : ""}
        ${rincianKeluar.penyusutan > 0 ? `<div class="baris-rincian"><span>📉 Penyusutan Aset <small>(non-kas)</small></span><span>Rp ${rincianKeluar.penyusutan.toLocaleString("id-ID")}</span></div>` : ""}
        <div class="baris-rincian"><span>✍️ Pengeluaran Manual</span><span>Rp ${rincianKeluar.manual.toLocaleString("id-ID")}</span></div>
        ${rincianKeluar.lainnya > 0 ? `<div class="baris-rincian"><span>Lainnya</span><span>Rp ${rincianKeluar.lainnya.toLocaleString("id-ID")}</span></div>` : ""}
    `;

    let htmlRincianMasuk = Object.keys(rincianMasuk).map(sumber=>{
        let label = sumber === "toko" ? "🏪 Setoran Toko"
            : sumber === "manual" ? "✍️ Pemasukan Manual"
            : (sumber === "belanja-koin" || sumber === "koin") ? "🪙 Bonus Koin Shopee"
            : sumber;
        return `<div class="baris-rincian"><span>${label}</span><span>Rp ${rincianMasuk[sumber].toLocaleString("id-ID")}</span></div>`;
    }).join("");

    // KEKURANGAN PEMBAYARAN TOKO YANG DIIKHLASKAN (hanya catatan, bukan uang masuk/keluar,
    // jadi tidak ikut hitungan laba/rugi di atas)
    let titipanLaporan = JSON.parse(localStorage.getItem("titipanAizzay")) || [];
    let kekuranganBayar = titipanLaporan
        .filter(t => t.status === "selesai" && tanggalMasukPeriode(t.tanggalSettle, periode))
        .reduce((jumlah, t) => jumlah + Number(t.selisihIkhlas || 0), 0);

    let htmlKekurangan = kekuranganBayar > 0 ? `
        <div class="ringkasan-besar"><span>🤲 Kekurangan Pembayaran</span><span>Rp ${kekuranganBayar.toLocaleString("id-ID")}</span></div>
        <div class="sub-rincian"><p style="font-size:12px;color:#777;margin:2px 0;">Selisih setoran toko yang diikhlaskan. Hanya catatan, tidak masuk hitungan laba/rugi di atas.</p></div>
    ` : "";

    let adaLuar = luarLabaRugi.pinjaman > 0 || luarLabaRugi.aset > 0 || luarLabaRugi.pokok > 0;

    let htmlLuar = adaLuar ? `
        <div class="ringkasan-besar"><span>Di luar Laba/Rugi</span><span></span></div>
        <div class="sub-rincian">
            ${luarLabaRugi.pinjaman > 0 ? `<div class="baris-rincian"><span>🏦 Pinjaman masuk</span><span>Rp ${luarLabaRugi.pinjaman.toLocaleString("id-ID")}</span></div>` : ""}
            ${luarLabaRugi.aset > 0 ? `<div class="baris-rincian"><span>🏍️ Beli aset</span><span>Rp ${luarLabaRugi.aset.toLocaleString("id-ID")}</span></div>` : ""}
            ${luarLabaRugi.pokok > 0 ? `<div class="baris-rincian"><span>💳 Cicilan pokok</span><span>Rp ${luarLabaRugi.pokok.toLocaleString("id-ID")}</span></div>` : ""}
        </div>
    ` : "";

    area.innerHTML = `
        <div class="ringkasan-besar"><span>Total Pemasukan</span><span class="nominal-masuk">+ Rp ${totalMasuk.toLocaleString("id-ID")}</span></div>
        <div class="sub-rincian">${htmlRincianMasuk || "<p style='color:#999;'>Belum ada pemasukan bulan ini.</p>"}</div>

        <div class="ringkasan-besar"><span>Total Pengeluaran</span><span class="nominal-keluar">- Rp ${totalKeluar.toLocaleString("id-ID")}</span></div>
        <div class="sub-rincian">${htmlRincianKeluar}</div>

        <div class="ringkasan-besar">
            <span><b>${labaRugi >= 0 ? "LABA" : "RUGI"}</b></span>
            <span class="${labaRugi >= 0 ? "laba" : "rugi"}">Rp ${Math.abs(labaRugi).toLocaleString("id-ID")}</span>
        </div>

        ${htmlKekurangan}

        ${htmlLuar}
    `;

}


// ================== PENJUALAN PER TOKO ==================

function tampilPenjualanToko(){

    let area = document.getElementById("laporanToko");
    if(!area) return;

    let periode = ambilPeriodeTerpilih();
    let titipan = JSON.parse(localStorage.getItem("titipanAizzay")) || [];

    let selesaiPeriode = titipan.filter(t =>
        t.status === "selesai" && tanggalMasukPeriode(t.tanggalSettle, periode)
    );

    if(selesaiPeriode.length === 0){
        area.innerHTML = "<p style='color:#888;'>Belum ada penjualan (settle) bulan ini.</p>";
        return;
    }

    let rekapToko = {}; // { namaToko: { totalRp, totalTerjual, bagus, rusakBks, mlempem, tengik, jumlahSettle } }

    selesaiPeriode.forEach(t=>{

        let nama = t.toko || "(Tanpa nama)";

        if(!rekapToko[nama]){
            rekapToko[nama] = { totalRp: 0, totalTerjual: 0, bagus: 0, rusakBks: 0, mlempem: 0, tengik: 0, jumlahSettle: 0, kekuranganBayar: 0 };
        }

        rekapToko[nama].totalRp += Number(t.totalUangSettle || 0);
        rekapToko[nama].jumlahSettle += 1;
        rekapToko[nama].kekuranganBayar += Number(t.selisihIkhlas || 0);

        (t.itemsSettle || []).forEach(it=>{
            rekapToko[nama].totalTerjual += Number(it.jumlahTerjual || 0);
            rekapToko[nama].bagus += Number(it.returBagus || 0);
            rekapToko[nama].rusakBks += Number(it.returRusakBks || 0);
            rekapToko[nama].mlempem += Number(it.returMlempem || 0);
            rekapToko[nama].tengik += Number(it.returTengik || 0);
        });

    });

    let namaTokoUrut = Object.keys(rekapToko).sort((a, b)=> rekapToko[b].totalRp - rekapToko[a].totalRp);

    area.innerHTML = namaTokoUrut.map(nama=>{

        let r = rekapToko[nama];

        let rincianRetur = [];
        if(r.bagus > 0) rincianRetur.push("Bagus " + r.bagus);
        if(r.rusakBks > 0) rincianRetur.push("Rusak Bks " + r.rusakBks);
        if(r.mlempem > 0) rincianRetur.push("Mlempem " + r.mlempem);
        if(r.tengik > 0) rincianRetur.push("Tengik " + r.tengik);

        return `
        <div class="baris-toko">
            <div class="nama-toko">${nama}</div>
            <div>Terjual: ${r.totalTerjual} bks — Rp ${r.totalRp.toLocaleString("id-ID")} (${r.jumlahSettle}x settle)</div>
            ${rincianRetur.length > 0 ? `<div class="rincian-retur">🔴 Retur: ${rincianRetur.join(", ")}</div>` : ""}
            ${r.kekuranganBayar > 0 ? `<div>🤲 Kekurangan pembayaran: Rp ${r.kekuranganBayar.toLocaleString("id-ID")}</div>` : ""}
        </div>
        `;

    }).join("");

}


// ================== REKAP STOK (SNAPSHOT SAAT INI, BUKAN PER PERIODE) ==================

function ambilItemsBelanja(record){
    if(record.items) return record.items;
    if(record.kode){
        return [{ kode: record.kode, jumlahBal: record.jumlahBal }];
    }
    return [];
}

function ambilItemsPacking(record){
    if(record.items) return record.items;
    if(record.kode){
        return [{
            kode: record.kode,
            balDipakai: record.balDipakai,
            hasilBungkus: record.hasilBungkus
        }];
    }
    return [];
}

function tampilRekapStok(){

    let area = document.getElementById("laporanStok");
    if(!area) return;

    let produkList = JSON.parse(localStorage.getItem("produkAizzay")) || [];
    let belanja = JSON.parse(localStorage.getItem("belanjaAizzay")) || [];
    let packing = JSON.parse(localStorage.getItem("packingAizzay")) || [];
    let titipan = JSON.parse(localStorage.getItem("titipanAizzay")) || [];

    let aktif = produkList.filter(p => p.status !== "nonaktif");

    if(aktif.length === 0){
        area.innerHTML = "<p style='color:#888;'>Belum ada produk.</p>";
        return;
    }

    let baris = aktif.map(p=>{

        let kode = p.kode;

        // Stok Bal di gudang = total dibeli - total sudah diambil packing (ambil maupun selesai)
        let totalBeliBal = 0;
        belanja.forEach(b=>{
            ambilItemsBelanja(b).forEach(it=>{
                if(samaKode(it.kode, kode)) totalBeliBal += Number(it.jumlahBal || 0);
            });
        });
        let totalDiambilPacking = 0;
        packing.forEach(pk=>{
            ambilItemsPacking(pk).forEach(it=>{
                if(samaKode(it.kode, kode)) totalDiambilPacking += Number(it.balDipakai || 0);
            });
        });
        let stokBal = totalBeliBal - totalDiambilPacking;

        // Stok Bungkus di gudang (siap kirim) = total hasil packing selesai - total sudah dikirim ke semua toko (semua status)
        let totalHasilPacking = 0;
        packing.filter(pk => pk.status === "selesai").forEach(pk=>{
            ambilItemsPacking(pk).forEach(it=>{
                if(samaKode(it.kode, kode)) totalHasilPacking += Number(it.hasilBungkus || 0);
            });
        });

        let totalDikirimSemua = 0;
        titipan.forEach(t=>{
            (t.items || []).forEach(it=>{
                if(samaKode(it.kode, kode)) totalDikirimSemua += Number(it.jumlahKirim || 0);
            });
        });

        let stokBungkusGudang = totalHasilPacking - totalDikirimSemua;

        // Stok yang masih di toko (titipan yang belum di-settle)
        let stokDiToko = 0;
        titipan.filter(t => t.status !== "selesai").forEach(t=>{
            (t.items || []).forEach(it=>{
                if(samaKode(it.kode, kode)) stokDiToko += Number(it.jumlahKirim || 0);
            });
        });

        return { kode, nama: p.nama, stokBal, stokBungkusGudang, stokDiToko };

    });

    area.innerHTML = `
        <table class="tabel-stok">
        <tr>
            <th>Produk</th>
            <th>Bal</th>
            <th>Bks Gudang</th>
            <th>Bks di Toko</th>
        </tr>
        ${baris.map(b => `
        <tr>
            <td>${b.kode} - ${b.nama}</td>
            <td>${b.stokBal}</td>
            <td>${b.stokBungkusGudang}</td>
            <td>${b.stokDiToko}</td>
        </tr>
        `).join("")}
        </table>
    `;

}


// AGAR BISA DIPANGGIL DARI HTML
window.muatLaporan = muatLaporan;
