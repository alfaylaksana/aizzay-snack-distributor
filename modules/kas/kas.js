import { db } from "../firebase.js";

import {
collection,
getDocs,
doc,
setDoc,
deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";


// DATA KAS (tiap record = 1 transaksi: pemasukan/pengeluaran/transfer)
let kas = JSON.parse(localStorage.getItem("kasAizzay")) || [];

// ID TRANSAKSI KAS YANG SEDANG DIEDIT (null kalau sedang input transaksi baru)
let sedangEditKasId = null;

// ANTRIAN ID YANG PERLU DIHAPUS DARI FIREBASE (untuk yang dihapus saat offline)
let antrianHapus = JSON.parse(localStorage.getItem("kasHapusAizzay")) || [];


// SET TANGGAL DEFAULT HARI INI
let inputTanggal = document.getElementById("tanggalKas");
if(inputTanggal){
    inputTanggal.value = tanggalHariIniLokal();
}

// TANGGAL HARI INI MENURUT JAM DI HP (BUKAN UTC), UNTUK FORM TRANSFER
function tanggalHariIniLokal(){
    let d = new Date();
    let bln = String(d.getMonth() + 1).padStart(2, "0");
    let tgl = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + bln + "-" + tgl;
}

let inputTanggalTransfer = document.getElementById("tanggalTransfer");
if(inputTanggalTransfer){
    inputTanggalTransfer.value = tanggalHariIniLokal();
}

// NAMA BULAN SINGKAT UNTUK KETERANGAN SIKLUS PAYLATER
const NAMA_BULAN_SINGKAT = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];


// SIKLUS TAGIHAN PAYLATER: tanggal 21 s.d. tanggal 20 bulan berikutnya.
// Kunci siklus = bulan tempat siklus BERAKHIR (YYYY-MM). Contoh: 05-12-2026 -> "2026-12" (21 Nov - 20 Des),
// 21-12-2026 -> "2027-01" (21 Des - 20 Jan). (Sama dengan aturan di belanja.js)
function kunciSiklusPayLater(tanggal){

    let [tahun, bulan, hari] = String(tanggal).split("-").map(Number);

    if(hari >= 21){
        bulan += 1;
        if(bulan > 12){
            bulan = 1;
            tahun += 1;
        }
    }

    return tahun + "-" + String(bulan).padStart(2, "0");

}

function infoSiklusPayLater(kunci, nama){

    let [tahunAkhir, bulanAkhir] = kunci.split("-").map(Number);

    let tahunAwal = tahunAkhir;
    let bulanAwal = bulanAkhir - 1;
    if(bulanAwal < 1){
        bulanAwal = 12;
        tahunAwal -= 1;
    }

    let awal = "21 " + NAMA_BULAN_SINGKAT[bulanAwal - 1] + (tahunAwal !== tahunAkhir ? " " + tahunAwal : "");
    let akhir = "20 " + NAMA_BULAN_SINGKAT[bulanAkhir - 1] + " " + tahunAkhir;

    return {
        label: nama + " (" + awal + " - " + akhir + ")",
        tanggalAkhir: kunci + "-20"
    };

}


// PINJAMAN PAYLATER PRIBADI
// Satu entri "Pinjaman masuk" di Kas Pribadi per SIKLUS TAGIHAN (id tetap: paylaterpribadi_YYYY-MM).
// Nominalnya dihitung ulang dari semua pengeluaran Kas Pribadi yang dicentang "Dibayar lewat PayLater" di siklus itu.
// Mengubah array kas di memori (penyimpanan & sinkron dilakukan pemanggil). Mengembalikan true kalau ada yang berubah.
function sinkronPinjamanPayLaterPribadi(){

    let totalSiklus = {};

    kas.forEach(t=>{
        if(!t.viaPaylater || t.kas !== "pribadi" || t.jenis !== "keluar" || !t.tanggal) return;
        let kunci = kunciSiklusPayLater(t.tanggal);
        // Tagihan PayLater = pengeluaran dikurangi koin Shopee yang dipakai di transaksi itu (kalau ada)
        totalSiklus[kunci] = (totalSiklus[kunci] || 0) + Number(t.nominal || 0) - Number(t.koinDipakai || 0);
    });

    let semuaSiklus = new Set(Object.keys(totalSiklus));
    kas.filter(t => String(t.id).startsWith("paylaterpribadi_")).forEach(t => semuaSiklus.add(t.sumberId));

    let berubah = false;

    semuaSiklus.forEach(kunci=>{

        let id = "paylaterpribadi_" + kunci;
        let total = totalSiklus[kunci] || 0;
        let entri = kas.find(t => t.id === id);
        let adaCicilan = kas.some(t => t.utangId === id);
        let siklus = infoSiklusPayLater(kunci, "PayLater Pribadi");

        if(total > 0 || (entri && adaCicilan)){

            if(!entri){

                kas.push({
                    id: id,
                    tanggal: siklus.tanggalAkhir,
                    kas: "pribadi",
                    jenis: "masuk",
                    nominal: total,
                    catatan: siklus.label,
                    sumber: "paylater",
                    sumberId: kunci,
                    kategori: "pinjaman",
                    sinkron: false
                });
                berubah = true;

            } else if(Number(entri.nominal) !== total || entri.catatan !== siklus.label || entri.tanggal !== siklus.tanggalAkhir){

                entri.nominal = total;
                entri.catatan = siklus.label;
                entri.tanggal = siklus.tanggalAkhir;
                entri.sinkron = false;
                berubah = true;

            }

        } else if(entri){

            // Tidak ada lagi pengeluaran PayLater di siklus itu dan belum ada cicilan: hapus entri pinjamannya
            kas = kas.filter(t => t.id !== id);
            antrianHapus.push(id);
            simpanAntrianHapus();
            berubah = true;

        }

    });

    return berubah;

}


// TAMPILKAN PILIHAN "DIBAYAR LEWAT PAYLATER" HANYA UNTUK PENGELUARAN BIASA DI KAS PRIBADI
function aturBarisPaylaterKas(){

    let baris = document.getElementById("barisPaylaterKas");
    if(!baris) return;

    let pribadi = document.getElementById("kasTujuan").value === "pribadi";
    let keluar = document.getElementById("jenisKas").value === "keluar";
    let biasa = document.getElementById("kategoriKas").value === "";

    let tampil = pribadi && keluar && biasa;

    baris.style.display = tampil ? "block" : "none";

    if(!tampil){
        document.getElementById("viaPaylaterKas").checked = false;
    }

}


// PETA UTANG (id -> data utang) UNTUK PENANDA LUNAS DI RIWAYAT; DIISI ULANG SETIAP tampilKas()
let petaUtang = {};

// PENANDA LUNAS / SISA UNTUK PINJAMAN PAYLATER SAJA (sumber "paylater")
function penandaPayLater(t){

    if(t.sumber !== "paylater") return "";

    let u = petaUtang[t.id];
    if(!u) return "";

    return u.sisa <= 0
        ? `<span class="label-kas label-lunas">✅ Lunas</span>`
        : `<span class="label-kas label-sisa">⏳ Sisa Rp ${u.sisa.toLocaleString("id-ID")}</span>`;

}


// LABEL KATEGORI UNTUK TAMPILAN
const LABEL_KATEGORI = {
    "pinjaman": "Pinjaman",
    "aset": "Aset",
    "cicilan": "Cicilan",
    "cicilan-pokok": "Cicilan pokok",
    "cicilan-bunga": "Bunga/biaya"
};


// PORSI POKOK & BUNGA DARI SATU ENTRI CICILAN
// "cicilan" = total dibayar (nominal) dengan porsi bunga di field bunga
// "cicilan-pokok" / "cicilan-bunga" = format lama, tetap dibaca supaya data lama aman
function porsiCicilan(t){

    let nominal = Number(t.nominal || 0);

    if(t.kategori === "cicilan"){
        let bunga = Math.min(Math.max(Number(t.bunga || 0), 0), nominal);
        return { pokok: nominal - bunga, bunga: bunga };
    }
    if(t.kategori === "cicilan-pokok"){
        return { pokok: nominal, bunga: 0 };
    }
    if(t.kategori === "cicilan-bunga"){
        return { pokok: 0, bunga: nominal };
    }
    return { pokok: 0, bunga: 0 };

}


// KOIN SHOPEE: entri disimpan di data kas dengan kas:"koin",
// jadi tidak ikut saldo Usaha/Pribadi, tapi tetap ikut sinkron Firebase.
// Kartunya dibuat dari sini supaya index.html tidak perlu diubah.
function pasangKartuKoin(){

    if(document.getElementById("kartuKoin")) return;

    let riwayat = document.getElementById("daftarKas");
    if(!riwayat) return;
    let patokan = riwayat.closest(".card") || riwayat;

    let gaya = "font-size:12px;width:100%;box-sizing:border-box;margin-bottom:6px;";

    let kartu = document.createElement("div");
    kartu.id = "kartuKoin";
    kartu.className = "card";
    kartu.innerHTML = `
        <div style="font-size:12px;font-weight:bold;">🪙 Saldo Koin Shopee</div>
        <div id="saldoKoin" style="font-size:18px;font-weight:bold;margin:4px 0 2px;"></div>
        <div id="koinTerpakaiSiklus" style="font-size:12px;margin-bottom:8px;"></div>

        <div style="display:flex;gap:8px;align-items:center;justify-content:center;margin-bottom:6px;">
            <input type="number" id="jumlahKoin" inputmode="numeric" placeholder="Jumlah koin" value="5000" style="font-size:14px;flex:0 0 auto;width:88px;height:38px;padding:0 8px;box-sizing:border-box;margin:0;text-align:center;">
            <button type="button" id="tombolKoinMasuk" style="font-size:12px;white-space:nowrap;margin:0;width:auto;flex:0 0 auto;height:38px;padding:0 12px;box-sizing:border-box;">+ Koin Masuk</button>
        </div>

        <details>
            <summary style="font-size:12px;cursor:pointer;">Lainnya</summary>
            <div style="margin-top:8px;">
                <div style="font-size:12px;margin-bottom:4px;">Tanggal koin masuk</div>
                <input type="date" id="tanggalKoin" style="${gaya}">

                <div style="font-size:12px;font-weight:bold;margin:8px 0 6px;">Pakai Koin manual (di luar menu Belanja)</div>
                <input type="date" id="tanggalPakaiKoin" style="${gaya}">
                <input type="number" id="totalBelanjaKoin" inputmode="numeric" placeholder="Total harga belanja (Rp)" style="${gaya}">
                <input type="number" id="pakaiKoin" inputmode="numeric" placeholder="Koin yang dipakai" style="${gaya}">
                <select id="kasPakaiKoin" style="${gaya}">
                    <option value="usaha">Kas Usaha</option>
                    <option value="pribadi">Kas Pribadi</option>
                </select>
                <input type="text" id="catatanPakaiKoin" placeholder="Belanja apa?" style="${gaya}">
                <label style="display:block;font-size:12px;margin-bottom:6px;">
                    <input type="checkbox" id="sudahTercatatKoin"> Belanjanya sudah tercatat (misal lewat menu Belanja)
                </label>
                <label id="barisPaylaterKoin" style="display:none;font-size:12px;margin-bottom:6px;">
                    <input type="checkbox" id="viaPaylaterKoin"> Dibayar lewat PayLater (tagihan = total dikurangi koin)
                </label>
                <button type="button" id="tombolPakaiKoin" style="${gaya}">Simpan Pakai Koin</button>
                <button type="button" id="tombolKoreksiKoin" style="${gaya}">Koreksi Saldo Koin</button>
            </div>
        </details>
    `;

    patokan.parentNode.insertBefore(kartu, patokan);

    document.getElementById("tanggalKoin").value = tanggalHariIniLokal();
    document.getElementById("tombolKoinMasuk").addEventListener("click", simpanKoinMasuk);
    document.getElementById("tanggalPakaiKoin").value = tanggalHariIniLokal();
    document.getElementById("tombolPakaiKoin").addEventListener("click", simpanPakaiKoin);
    document.getElementById("kasPakaiKoin").addEventListener("change", aturBarisPaylaterKoin);
    document.getElementById("sudahTercatatKoin").addEventListener("change", aturBarisPaylaterKoin);
    document.getElementById("tombolKoreksiKoin").addEventListener("click", koreksiKoin);

}

// PILIHAN PAYLATER PADA PAKAI KOIN: hanya untuk Kas Pribadi dan belanja yang belum tercatat
function aturBarisPaylaterKoin(){

    let baris = document.getElementById("barisPaylaterKoin");
    if(!baris) return;

    let tampil = document.getElementById("kasPakaiKoin").value === "pribadi" &&
                 !document.getElementById("sudahTercatatKoin").checked;

    baris.style.display = tampil ? "block" : "none";

    if(!tampil){
        document.getElementById("viaPaylaterKoin").checked = false;
    }

}


// KOIN TERPAKAI DALAM SIKLUS TAGIHAN SHOPEE (tanggal 21 s.d. 20 bulan berikutnya)
function hitungKoinTerpakaiSiklus(){

    let sekarang = new Date();
    let tahun = sekarang.getFullYear();
    let bulan = sekarang.getMonth(); // 0-11
    let hari = sekarang.getDate();

    let awal, akhir;

    if(hari >= 21){
        awal = new Date(tahun, bulan, 21);
        akhir = new Date(tahun, bulan + 1, 20);
    } else {
        awal = new Date(tahun, bulan - 1, 21);
        akhir = new Date(tahun, bulan, 20);
    }

    let fmt = d => d.getFullYear() + "-" +
        String(d.getMonth() + 1).padStart(2, "0") + "-" +
        String(d.getDate()).padStart(2, "0");

    let nama = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];

    let dari = fmt(awal);
    let sampai = fmt(akhir);

    let total = kas
        .filter(t => t.kas === "koin" && t.jenis === "keluar" &&
                     t.catatan !== "Koreksi Koin" &&
                     t.tanggal >= dari && t.tanggal <= sampai)
        .reduce((j, t) => j + Number(t.nominal || 0), 0);

    return {
        total: total,
        label: "21 " + nama[awal.getMonth()] + " - 20 " + nama[akhir.getMonth()]
    };

}


function simpanKoinMasuk(){

    let tanggal = document.getElementById("tanggalKoin").value;
    let jumlah = Number(document.getElementById("jumlahKoin").value);

    if(!tanggal){
        alert("Tanggal belum diisi");
        return;
    }

    if(!Number.isInteger(jumlah) || jumlah <= 0){
        alert("Jumlah koin harus angka bulat lebih dari 0");
        return;
    }

    kas.push({
        id: Date.now() + "_" + Math.random().toString(36).slice(2),
        tanggal: tanggal,
        kas: "koin",
        jenis: "masuk",
        nominal: jumlah,
        catatan: "Koin Shopee masuk",
        sumber: "koin",
        sinkron: false
    });

    simpanStorage();
    tampilSaldo();
    tampilKas();
    sinkronKeFirebase();

    alert("Koin tercatat");

}


function entriKoin(data){
    return Object.assign({
        id: Date.now() + "_" + Math.random().toString(36).slice(2),
        sumber: "koin",
        sinkron: false
    }, data);
}

function selesaiCatatKoin(){
    simpanStorage();
    tampilSaldo();
    tampilKas();
    sinkronKeFirebase();
}

// PAKAI KOIN: saldo koin berkurang, kas rupiah hanya berkurang sebesar bagian tunai.
// Harga penuh tetap tercatat sebagai pengeluaran, nilai koin sebagai pemasukan "Bonus Koin".
function simpanPakaiKoin(){

    let tanggal = document.getElementById("tanggalPakaiKoin").value;
    let total = Number(document.getElementById("totalBelanjaKoin").value);
    let koin = Number(document.getElementById("pakaiKoin").value);
    let kasBayar = document.getElementById("kasPakaiKoin").value;
    let ket = document.getElementById("catatanPakaiKoin").value.trim();
    let sudahTercatat = document.getElementById("sudahTercatatKoin").checked;

    if(!tanggal){
        alert("Tanggal belum diisi");
        return;
    }

    if(!Number.isInteger(koin) || koin <= 0){
        alert("Koin yang dipakai harus angka bulat lebih dari 0");
        return;
    }

    if(koin > hitungSaldo("koin")){
        alert("Koin tidak cukup. Koreksi saldo koin dulu kalau beda dengan di Shopee");
        return;
    }

    if(!sudahTercatat && (!total || total < koin)){
        alert("Total harga belanja harus diisi dan tidak boleh lebih kecil dari koin");
        return;
    }

    let viaPaylater = kasBayar === "pribadi" && !sudahTercatat &&
        document.getElementById("viaPaylaterKoin").checked;

    let grup = "koin_" + Date.now() + "_" + Math.random().toString(36).slice(2);
    let catatan = ket ? " - " + ket : "";

    kas.push(entriKoin({
        tanggal: tanggal, kas: "koin", jenis: "keluar", nominal: koin,
        catatan: "Koin dipakai" + catatan, transferId: grup
    }));

    if(!sudahTercatat){

        let keluar = entriKoin({
            tanggal: tanggal, kas: kasBayar, jenis: "keluar", nominal: total,
            catatan: (ket || "Belanja pakai koin"), transferId: grup
        });

        if(viaPaylater){
            keluar.viaPaylater = true;
            keluar.koinDipakai = koin;
        }

        kas.push(keluar);

    }

    kas.push(entriKoin({
        tanggal: tanggal, kas: kasBayar, jenis: "masuk", nominal: koin,
        catatan: "Bonus Koin Shopee" + catatan, transferId: grup
    }));

    if(viaPaylater){
        sinkronPinjamanPayLaterPribadi();
        tampilUtang();
        tampilAset();
    }

    selesaiCatatKoin();

    document.getElementById("viaPaylaterKoin").checked = false;
    aturBarisPaylaterKoin();

    ["totalBelanjaKoin", "pakaiKoin", "catatanPakaiKoin"].forEach(id => {
        document.getElementById(id).value = "";
    });
    document.getElementById("sudahTercatatKoin").checked = false;

    alert("Pemakaian koin tercatat");

}

// KOREKSI: isi saldo asli di Shopee, selisihnya dicatat otomatis
function koreksiKoin(){

    let saldo = hitungSaldo("koin");
    let isi = prompt("Saldo koin di Shopee sekarang berapa?", saldo);
    if(isi === null || isi.trim() === "") return;

    let asli = Number(isi);

    if(!Number.isInteger(asli) || asli < 0){
        alert("Isi angka bulat, tanpa titik");
        return;
    }

    if(asli === saldo) return;

    kas.push(entriKoin({
        tanggal: tanggalHariIniLokal(), kas: "koin",
        jenis: asli > saldo ? "masuk" : "keluar",
        nominal: Math.abs(asli - saldo),
        catatan: "Koreksi Koin"
    }));

    selesaiCatatKoin();

}


// TAMPIL DULUAN DARI LOCAL STORAGE (offline-first)
pasangKartuKoin();
tampilSaldo();
tampilUtang();
tampilAset();
tampilKas();


// UBAH FORMAT TANGGAL DARI YYYY-MM-DD (input HTML) JADI DD-MM-YYYY (tampilan)
function formatTanggalID(tgl){
    if(!tgl) return "";
    let bagian = tgl.split("-");
    if(bagian.length !== 3) return tgl;
    return bagian[2] + "-" + bagian[1] + "-" + bagian[0];
}


// SIMPAN LOCAL STORAGE
function simpanStorage(){
    localStorage.setItem(
        "kasAizzay",
        JSON.stringify(kas)
    );
}

// SIMPAN ANTRIAN HAPUS KE LOCAL STORAGE
function simpanAntrianHapus(){
    localStorage.setItem(
        "kasHapusAizzay",
        JSON.stringify(antrianHapus)
    );
}


// LABEL NAMA KAS UNTUK TAMPILAN
function labelKas(kasKey){
    if(kasKey === "koin") return "Koin";
    return kasKey === "usaha" ? "Usaha" : "Pribadi";
}


// HITUNG DAFTAR UTANG (DITURUNKAN DARI ENTRI KAS, TIDAK ADA KOLEKSI BARU)
// sisa = nominal pinjaman - total cicilan pokok yang menunjuk ke pinjaman itu
function hitungDaftarUtang(){

    return kas
        .filter(t => t.kategori === "pinjaman")
        .map(p => {

            let cicilan = kas.filter(t =>
                t.utangId === p.id && (t.kategori === "cicilan" || t.kategori === "cicilan-pokok")
            );

            let semuaBayar = kas.filter(t => t.utangId === p.id);

            let terbayar = semuaBayar.reduce((s, t)=> s + porsiCicilan(t).pokok, 0);
            let totalBunga = semuaBayar.reduce((s, t)=> s + porsiCicilan(t).bunga, 0);
            let nominal = Number(p.nominal || 0);

            return {
                id: p.id,
                nama: p.catatan || "(tanpa catatan)",
                tanggal: p.tanggal,
                nominal: nominal,
                terbayar: terbayar,
                totalBunga: totalBunga,
                sisa: nominal - terbayar,
                jumlahCicilan: cicilan.length
            };

        })
        .sort((a, b)=> new Date(b.tanggal) - new Date(a.tanggal));

}


// TAMPILKAN DAFTAR UTANG (KARTU DISEMBUNYIKAN KALAU BELUM ADA PINJAMAN)
function tampilUtang(){

    let kartu = document.getElementById("kartuUtang");
    let area = document.getElementById("daftarUtang");
    if(!kartu || !area) return;

    let daftar = hitungDaftarUtang();

    if(daftar.length === 0){
        kartu.style.display = "none";
        return;
    }

    kartu.style.display = "block";

    let totalSisa = daftar.reduce((s, u)=> s + Math.max(u.sisa, 0), 0);

    area.innerHTML = `
        <div class="utang-detail"><span><b>Total sisa utang</b></span><span class="utang-sisa">Rp ${totalSisa.toLocaleString("id-ID")}</span></div>
        ${daftar.map(u => `
        <div class="baris-utang">
            <div class="utang-nama">${u.nama}</div>
            <div class="utang-detail"><span>Pinjaman (${formatTanggalID(u.tanggal)})</span><span>Rp ${u.nominal.toLocaleString("id-ID")}</span></div>
            <div class="utang-detail"><span>Pokok terbayar (${u.jumlahCicilan}x)</span><span>Rp ${u.terbayar.toLocaleString("id-ID")}</span></div>
            ${u.totalBunga > 0 ? `<div class="utang-detail"><span>Bunga/biaya dibayar</span><span>Rp ${u.totalBunga.toLocaleString("id-ID")}</span></div>` : ""}
            <div class="utang-detail"><span>Sisa</span><span class="${u.sisa > 0 ? "utang-sisa" : "utang-lunas"}">${u.sisa > 0 ? "Rp " + u.sisa.toLocaleString("id-ID") : "LUNAS"}</span></div>
        </div>
        `).join("")}
    `;

}


// PENYUSUTAN BULANAN SATU ENTRI ASET = harga / umur pakai (bulan) x porsi usaha
// (hanya dihitung kalau umurBulan dan porsiUsaha sudah diatur di entri itu)
function penyusutanBulanan(t){

    if(t.kategori !== "aset") return 0;

    let umur = Number(t.umurBulan);
    if(!(umur > 0) || t.porsiUsaha === undefined || t.porsiUsaha === null) return 0;

    let porsi = Math.min(Math.max(Number(t.porsiUsaha), 0), 100);

    return Math.round((Number(t.nominal || 0) / umur) * (porsi / 100));

}


// TAMPILKAN DAFTAR ASET (DARI ENTRI KAS BERKATEGORI "aset", KAS USAHA MAUPUN PRIBADI)
function tampilAset(){

    let kartu = document.getElementById("kartuAset");
    let area = document.getElementById("daftarAset");
    if(!kartu || !area) return;

    let daftar = kas
        .filter(t => t.kategori === "aset")
        .sort((a, b)=> new Date(b.tanggal) - new Date(a.tanggal));

    if(daftar.length === 0){
        kartu.style.display = "none";
        return;
    }

    kartu.style.display = "block";

    area.innerHTML = daftar.map(t => {

        let diatur = Number(t.umurBulan) > 0 && t.porsiUsaha !== undefined && t.porsiUsaha !== null;

        let infoPenyusutan = diatur
            ? `<div class="utang-detail"><span>Umur pakai / porsi usaha</span><span>${t.umurBulan} bln / ${t.porsiUsaha}%</span></div>
               <div class="utang-detail"><span>Penyusutan per bulan</span><span class="utang-sisa">Rp ${penyusutanBulanan(t).toLocaleString("id-ID")}</span></div>`
            : `<div class="utang-detail"><span>Penyusutan</span><span>Belum diatur</span></div>`;

        return `
        <div class="baris-utang">
            <div class="utang-nama">${t.catatan || "(tanpa catatan)"}</div>
            <div class="utang-detail"><span>${formatTanggalID(t.tanggal)} - ${labelKas(t.kas)}</span><span>Rp ${Number(t.nominal || 0).toLocaleString("id-ID")}</span></div>
            ${infoPenyusutan}
            <button onclick="aturPenyusutan('${t.id}')">⚙️ Atur Penyusutan</button>
        </div>
        `;

    }).join("");

}


// ATUR UMUR PAKAI & PORSI USAHA UNTUK SATU ENTRI ASET
function aturPenyusutan(id){

    let t = kas.find(x => x.id === id);
    if(!t || t.kategori !== "aset") return;

    let umurLama = Number(t.umurBulan) > 0 ? t.umurBulan : 60;

    let inputUmur = prompt(
        "Umur pakai berapa bulan?\n(misal 60 = 5 tahun. Isi 0 untuk menghapus pengaturan penyusutan)",
        umurLama
    );

    if(inputUmur === null) return;

    let umur = Number(inputUmur);

    if(isNaN(umur) || umur < 0 || umur > 600 || !Number.isInteger(umur)){
        alert("Umur pakai harus bilangan bulat 0 sampai 600 bulan");
        return;
    }

    if(umur === 0){

        delete t.umurBulan;
        delete t.porsiUsaha;
        t.sinkron = false;

        simpanStorage();
        tampilAset();
        sinkronKeFirebase();
        return;

    }

    let porsiLama = (t.porsiUsaha !== undefined && t.porsiUsaha !== null) ? t.porsiUsaha : 70;

    let inputPorsi = prompt(
        "Berapa persen dipakai untuk usaha? (0 sampai 100)",
        porsiLama
    );

    if(inputPorsi === null) return;

    let porsi = Number(inputPorsi);

    if(inputPorsi.toString().trim() === "" || isNaN(porsi) || porsi < 0 || porsi > 100){
        alert("Porsi usaha harus angka 0 sampai 100");
        return;
    }

    t.umurBulan = umur;
    t.porsiUsaha = porsi;
    t.sinkron = false;

    simpanStorage();
    tampilAset();

    sinkronKeFirebase();

}


// ATUR FORM SESUAI KATEGORI (JENIS DIKUNCI, PILIHAN UTANG MUNCUL UNTUK CICILAN)
function ubahKategoriKas(){

    let kategori = document.getElementById("kategoriKas").value;
    let selJenis = document.getElementById("jenisKas");
    let blokUtang = document.getElementById("blokUtangKas");
    let selUtang = document.getElementById("utangKas");

    if(kategori === "pinjaman"){
        selJenis.value = "masuk";
        selJenis.disabled = true;
    } else if(kategori === ""){
        selJenis.disabled = false;
    } else {
        selJenis.value = "keluar";
        selJenis.disabled = true;
    }

    document.getElementById("blokBungaKas").style.display = (kategori === "cicilan") ? "block" : "none";

    aturBarisPaylaterKas();

    if(kategori === "cicilan"){

        // Saat mengedit cicilan, utang yang sedang dituju tetap ditampilkan (walau sudah lunas),
        // dan sisanya ditampilkan tanpa cicilan yang sedang diedit itu sendiri
        let entriEdit = sedangEditKasId ? kas.find(x => x.id === sedangEditKasId) : null;
        let utangEdit = entriEdit ? entriEdit.utangId : null;

        let daftar = hitungDaftarUtang().filter(u => u.sisa > 0 || u.id === utangEdit);

        let opsi = daftar.map(u => {
            let sisaTampil = u.sisa + ((entriEdit && u.id === utangEdit) ? porsiCicilan(entriEdit).pokok : 0);
            return `<option value="${u.id}">${u.nama} (sisa Rp ${sisaTampil.toLocaleString("id-ID")})</option>`;
        }).join("");

        if(daftar.length === 0){
            opsi = `<option value="">Belum ada utang aktif</option>`;
        }

        selUtang.innerHTML = opsi;
        blokUtang.style.display = "block";

    } else {

        blokUtang.style.display = "none";

    }

}


// HITUNG SALDO SATU KAS
function hitungSaldo(kasKey){

    return kas
        .filter(t => t.kas === kasKey)
        .reduce((total, t)=>{
            let nominal = Number(t.nominal || 0);
            return total + (t.jenis === "masuk" ? nominal : -nominal);
        }, 0);

}


// TAMPILKAN SALDO KAS USAHA & PRIBADI
function tampilSaldo(){

    document.getElementById("saldoUsaha").textContent =
        "Rp " + hitungSaldo("usaha").toLocaleString("id-ID");

    document.getElementById("saldoPribadi").textContent =
        "Rp " + hitungSaldo("pribadi").toLocaleString("id-ID");

    let elKoin = document.getElementById("saldoKoin");
    if(elKoin){
        elKoin.textContent = hitungSaldo("koin").toLocaleString("id-ID") + " koin";
    }

    let elSiklus = document.getElementById("koinTerpakaiSiklus");
    if(elSiklus){
        let info = hitungKoinTerpakaiSiklus();
        elSiklus.textContent = "Terpakai siklus tagihan (" + info.label + "): " +
            info.total.toLocaleString("id-ID") + " koin";
    }

}


// SIMPAN TRANSAKSI MANUAL (PEMASUKAN / PENGELUARAN)
function simpanTransaksiKas(){

    let tanggal = document.getElementById("tanggalKas").value;
    let kasTujuan = document.getElementById("kasTujuan").value;
    let jenis = document.getElementById("jenisKas").value;
    let nominal = Number(document.getElementById("nominalKas").value);
    let catatan = document.getElementById("catatanKas").value.trim();
    let kategori = document.getElementById("kategoriKas").value;
    let utangId = document.getElementById("utangKas").value;
    let bunga = Number(document.getElementById("bungaKas").value) || 0;

    if(!tanggal){
        alert("Tanggal belum diisi");
        return;
    }

    if(!nominal || nominal <= 0){
        alert("Nominal belum diisi / harus lebih dari 0");
        return;
    }

    if(kategori === "pinjaman" && !catatan){
        alert("Isi catatan dulu (misal: Pinjaman Shopee untuk motor) supaya utangnya mudah dikenali");
        return;
    }

    if(kategori === "cicilan"){

        if(!utangId){
            alert("Pilih dulu cicilan ini untuk utang yang mana");
            return;
        }

        if(bunga < 0 || bunga > nominal){
            alert("Bunga/biaya tidak boleh kurang dari 0 atau lebih besar dari total cicilan");
            return;
        }

        let pokok = nominal - bunga;
        let utang = hitungDaftarUtang().find(u => u.id === utangId);

        // Saat edit, pokok cicilan lama (ke utang yang sama) dikembalikan dulu ke sisa utang
        let entriLamaCek = sedangEditKasId ? kas.find(x => x.id === sedangEditKasId) : null;
        let pokokLamaDikembalikan = (entriLamaCek && entriLamaCek.utangId === utangId) ? porsiCicilan(entriLamaCek).pokok : 0;
        let sisaEfektif = utang ? utang.sisa + pokokLamaDikembalikan : 0;

        if(utang && pokok > sisaEfektif){
            let lanjut = confirm("Porsi pokok (Rp " + pokok.toLocaleString("id-ID") + ") melebihi sisa utang (Rp " + sisaEfektif.toLocaleString("id-ID") + "). Tetap simpan?");
            if(!lanjut) return;
        }

    }

    // MODE EDIT: ubah entri yang ada di tempat (ID tetap, jadi cicilan yang menunjuk ke pinjaman tidak putus)
    let entriLama = sedangEditKasId ? kas.find(x => x.id === sedangEditKasId) : null;
    let sebelumnyaPaylater = entriLama ? !!entriLama.viaPaylater : false;

    if(sedangEditKasId && !entriLama){
        alert("Transaksi yang sedang diedit tidak ditemukan (mungkin sudah dihapus)");
        keluarModeEditKas();
        return;
    }

    if(entriLama && entriLama.kategori === "pinjaman" && kategori !== "pinjaman"){
        let adaCicilan = kas.some(x => x.utangId === entriLama.id);
        if(adaCicilan){
            alert("Pinjaman ini masih punya catatan cicilan, jadi kategorinya tidak bisa diubah. Hapus dulu cicilannya kalau memang perlu.");
            return;
        }
    }

    let entri;

    if(entriLama){

        entri = entriLama;
        entri.tanggal = tanggal;
        entri.kas = kasTujuan;
        entri.jenis = jenis;
        entri.nominal = nominal;
        entri.catatan = catatan;
        entri.sinkron = false;

        // Bersihkan field kategori lama; akan diisi lagi sesuai pilihan sekarang
        delete entri.kategori;
        delete entri.utangId;
        delete entri.bunga;
        delete entri.viaPaylater;

        // Pengaturan penyusutan hanya berlaku untuk aset
        if(kategori !== "aset"){
            delete entri.umurBulan;
            delete entri.porsiUsaha;
        }

    } else {

        entri = {
            id: Date.now() + "_" + Math.random().toString(36).slice(2),
            tanggal: tanggal,
            kas: kasTujuan,
            jenis: jenis,
            nominal: nominal,
            catatan: catatan,
            sumber: "manual",
            sinkron: false
        };

    }

    // Field baru hanya ditambahkan kalau dipakai (Firestore menolak nilai undefined)
    if(kategori){
        entri.kategori = kategori;
    }

    if(kategori === "cicilan"){
        entri.utangId = utangId;
        entri.bunga = bunga;
    }

    // PayLater pribadi: hanya untuk pengeluaran biasa di Kas Pribadi
    if(kasTujuan === "pribadi" && jenis === "keluar" && !kategori && document.getElementById("viaPaylaterKas").checked){
        entri.viaPaylater = true;
    }

    if(!entriLama){
        kas.push(entri);
    }

    // Pinjaman PayLater pribadi dihitung ulang kalau entri ini (atau versi lamanya) bertanda PayLater
    if(entri.viaPaylater || sebelumnyaPaylater){
        sinkronPinjamanPayLaterPribadi();
    }

    simpanStorage();
    tampilSaldo();
    tampilUtang();
    tampilAset();

    let sedangMengedit = !!entriLama;

    document.getElementById("nominalKas").value = "";
    document.getElementById("catatanKas").value = "";
    document.getElementById("kategoriKas").value = "";
    document.getElementById("bungaKas").value = "";
    document.getElementById("viaPaylaterKas").checked = false;

    if(sedangMengedit){
        keluarModeEditKas();
        document.getElementById("tanggalKas").value = tanggalHariIniLokal();
    } else {
        ubahKategoriKas();
    }

    tampilKas();

    sinkronKeFirebase();

}


// TRANSAKSI MANUAL YANG BOLEH DIEDIT. Entri otomatis (Belanja, Toko, Packing, Koin, Transfer, PayLater)
// diubah lewat menu asalnya supaya datanya tidak saling bertabrakan.
function bisaDiedit(t){

    return (t.sumber === "manual" || !t.sumber) &&
           t.kas !== "koin" &&
           !t.transferId &&
           !String(t.id).startsWith("paylater");

}


// MASUK MODE EDIT: form di atas diisi data transaksi, entri asli tetap utuh di daftar sampai Simpan Perubahan ditekan
function editTransaksiKas(id){

    let t = kas.find(x => x.id === id);
    if(!t || !bisaDiedit(t)) return;

    sedangEditKasId = id;

    document.getElementById("tanggalKas").value = t.tanggal || tanggalHariIniLokal();
    document.getElementById("kasTujuan").value = t.kas;
    document.getElementById("kategoriKas").value = t.kategori || "";
    document.getElementById("nominalKas").value = t.nominal;
    document.getElementById("catatanKas").value = t.catatan || "";
    document.getElementById("bungaKas").value = t.kategori === "cicilan" ? (Number(t.bunga) || 0) : "";

    ubahKategoriKas(); // mengunci jenis sesuai kategori dan mengisi daftar utang

    let selJenis = document.getElementById("jenisKas");
    if(!selJenis.disabled){
        selJenis.value = t.jenis;
    }

    if(t.kategori === "cicilan"){
        document.getElementById("utangKas").value = t.utangId || "";
    }

    aturBarisPaylaterKas();
    document.getElementById("viaPaylaterKas").checked = !!t.viaPaylater;

    document.getElementById("infoEditKas").style.display = "block";
    document.getElementById("tombolSimpanKas").textContent = "💾 Simpan Perubahan";
    document.getElementById("tombolBatalEditKas").style.display = "inline-block";

    tampilKas();

    document.getElementById("tanggalKas").scrollIntoView({ behavior: "smooth", block: "center" });

}


function keluarModeEditKas(){

    sedangEditKasId = null;

    document.getElementById("infoEditKas").style.display = "none";
    document.getElementById("tombolSimpanKas").textContent = "💾 Simpan Transaksi";
    document.getElementById("tombolBatalEditKas").style.display = "none";

    ubahKategoriKas();

}


function batalEditKas(){

    document.getElementById("nominalKas").value = "";
    document.getElementById("catatanKas").value = "";
    document.getElementById("kategoriKas").value = "";
    document.getElementById("bungaKas").value = "";
    document.getElementById("viaPaylaterKas").checked = false;
    document.getElementById("tanggalKas").value = tanggalHariIniLokal();

    keluarModeEditKas();
    tampilKas();

}


// TRANSFER ANTAR KAS (BIKIN 2 RECORD BERPASANGAN: KELUAR DARI ASAL, MASUK KE TUJUAN)
function transferKas(){

    let dari = document.getElementById("transferDari").value;
    let ke = document.getElementById("transferKe").value;
    let nominal = Number(document.getElementById("nominalTransfer").value);
    let catatan = document.getElementById("catatanTransfer").value.trim();

    if(dari === ke){
        alert("Kas asal dan kas tujuan tidak boleh sama");
        return;
    }

    if(!nominal || nominal <= 0){
        alert("Nominal belum diisi / harus lebih dari 0");
        return;
    }

    let tanggal = document.getElementById("tanggalTransfer").value;

    if(!tanggal){
        alert("Tanggal transfer belum diisi");
        return;
    }

    let transferId = Date.now() + "_" + Math.random().toString(36).slice(2);

    let catatanKeluar = "Transfer ke Kas " + labelKas(ke) + (catatan ? " - " + catatan : "");
    let catatanMasuk = "Transfer dari Kas " + labelKas(dari) + (catatan ? " - " + catatan : "");

    kas.push({
        id: transferId + "_keluar",
        tanggal: tanggal,
        kas: dari,
        jenis: "keluar",
        nominal: nominal,
        catatan: catatanKeluar,
        sumber: "transfer",
        transferId: transferId,
        sinkron: false
    });

    kas.push({
        id: transferId + "_masuk",
        tanggal: tanggal,
        kas: ke,
        jenis: "masuk",
        nominal: nominal,
        catatan: catatanMasuk,
        sumber: "transfer",
        transferId: transferId,
        sinkron: false
    });

    simpanStorage();
    tampilSaldo();
    tampilKas();

    document.getElementById("nominalTransfer").value = "";
    document.getElementById("catatanTransfer").value = "";
    document.getElementById("tanggalTransfer").value = tanggalHariIniLokal();

    alert("Transfer berhasil dicatat");

    sinkronKeFirebase();

}


// HAPUS SATU TRANSAKSI (KALAU BAGIAN DARI TRANSFER, HAPUS PASANGANNYA JUGA)
function hapusTransaksiKas(id){

    let t = kas.find(x => x.id === id);
    if(!t) return;

    if(t.kategori === "pinjaman"){
        let adaCicilan = kas.some(x => x.utangId === t.id);
        if(adaCicilan){
            alert("Pinjaman ini masih punya catatan cicilan. Hapus dulu cicilannya, baru pinjamannya.");
            return;
        }
    }

    let pasangan = t.transferId
        ? kas.filter(x => x.transferId === t.transferId)
        : [t];

    let pesanKonfirmasi = t.transferId
        ? (t.sumber === "koin"
            ? "Ini bagian dari pemakaian koin. Hapus semua catatan yang terkait?"
            : "Ini bagian dari transfer antar kas. Hapus kedua sisi transfer ini?")
        : "Yakin hapus transaksi ini (" + (t.catatan || t.jenis) + (t.kas === "koin" ? ", koin " : ", Rp ") + Number(t.nominal).toLocaleString("id-ID") + ")?";

    let konfirmasi = confirm(pesanKonfirmasi);
    if(!konfirmasi) return;

    let idYangDihapus = pasangan.map(x => x.id);

    let adaPaylater = pasangan.some(x => x.viaPaylater);

    kas = kas.filter(x => !idYangDihapus.includes(x.id));

    if(sedangEditKasId && idYangDihapus.includes(sedangEditKasId)){
        keluarModeEditKas();
    }

    // Hapus pengeluaran PayLater pribadi -> nominal pinjaman siklusnya dihitung ulang
    let pinjamanBerubah = adaPaylater ? sinkronPinjamanPayLaterPribadi() : false;

    simpanStorage();
    tampilSaldo();
    tampilUtang();
    tampilAset();
    tampilKas();

    idYangDihapus.forEach(idHapus => antrianHapus.push(idHapus));
    simpanAntrianHapus();

    prosesAntrianHapus();

    if(pinjamanBerubah){
        sinkronKeFirebase();
    }

}


// TAMPIL RIWAYAT TRANSAKSI (DIKELOMPOKKAN PER BULAN, BULAN BERJALAN TERBUKA)
function tampilKas(){

    let area = document.getElementById("daftarKas");
    if(!area) return;

    petaUtang = {};
    hitungDaftarUtang().forEach(u => { petaUtang[u.id] = u; });

    let filter = document.getElementById("filterKas").value;

    let data = filter === "semua"
        ? kas
        : kas.filter(t => t.kas === filter);

    area.innerHTML = "";

    if(data.length === 0){
        area.innerHTML = "<p style='font-size:12px;color:#888;'>Belum ada transaksi.</p>";
        return;
    }

    let urut = [...data].sort((a, b)=>{
        return new Date(b.tanggal) - new Date(a.tanggal);
    });

    let kelompok = {};

    urut.forEach((t)=>{

        let tgl = t.tanggal ? new Date(t.tanggal) : null;

        let key = tgl
            ? tgl.getFullYear() + "-" + String(tgl.getMonth() + 1).padStart(2, "0")
            : "tanpa-tanggal";

        let label = tgl
            ? tgl.toLocaleDateString("id-ID", { month: "long", year: "numeric" })
            : "Tanpa Tanggal";

        if(!kelompok[key]){
            kelompok[key] = { label: label, items: [] };
        }

        kelompok[key].items.push(t);

    });

    let sekarang = new Date();
    let keyBulanIni = sekarang.getFullYear() + "-" + String(sekarang.getMonth() + 1).padStart(2, "0");

    Object.keys(kelompok).forEach((key)=>{

        let grup = kelompok[key];

        let htmlBaris = grup.items.map((t)=>{

            let kelasNominal = t.jenis === "masuk" ? "nominal-masuk" : "nominal-keluar";
            let tandaNominal = t.jenis === "masuk" ? "+ " : "- ";

            let sedangDiedit = (t.id === sedangEditKasId);

            return `
            <div class="baris-transaksi" ${sedangDiedit ? 'style="background:#fff3cd;"' : ""}>
                <div class="baris-kiri">
                    ${formatTanggalID(t.tanggal)}
                    <span class="label-kas">${labelKas(t.kas)}</span>
                    ${t.kategori ? `<span class="label-kas label-kategori">${LABEL_KATEGORI[t.kategori] || t.kategori}</span>` : ""}
                    ${t.viaPaylater ? `<span class="label-kas">💳 PayLater</span>` : ""}
                    ${penandaPayLater(t)}
                    <div class="baris-catatan">${t.catatan || ""}${t.kategori === "cicilan" ? `<br><small>pokok Rp ${porsiCicilan(t).pokok.toLocaleString("id-ID")} + bunga Rp ${porsiCicilan(t).bunga.toLocaleString("id-ID")}</small>` : ""}</div>
                </div>
                <div>
                    <span class="${kelasNominal}">
                        ${tandaNominal}${t.kas === "koin" ? "🪙 " : "Rp "}${Number(t.nominal || 0).toLocaleString("id-ID")}
                    </span>
                    <div class="aksi-baris">
                        ${bisaDiedit(t) ? `<button class="btn-icon" onclick="editTransaksiKas('${t.id}')">✏️</button>` : ""}
                        <button class="btn-icon" onclick="hapusTransaksiKas('${t.id}')">🗑️</button>
                    </div>
                </div>
            </div>
            `;

        }).join("");

        let terbuka = (key === keyBulanIni) ? "open" : "";

        area.innerHTML += `
        <details class="bulan-group" ${terbuka}>
            <summary>${grup.label} <span class="jumlah-bulan">(${grup.items.length})</span></summary>
            <div class="bulan-isi">${htmlBaris}</div>
        </details>
        `;

    });

}


// AMBIL DATA FIREBASE (sinkron di belakang layar, tidak menghalangi tampilan offline)
async function ambilKasFirebase(){

    try {

        const snapshot = await getDocs(
            collection(db, "kas")
        );

        snapshot.forEach((docSnap)=>{

            const dataFirebase = docSnap.data();

            // Jangan tarik ulang dokumen yang masih dalam antrian hapus
            // (mencegah entri lama "hidup lagi" akibat balapan proses hapus vs ambil data)
            if(antrianHapus.includes(dataFirebase.id)){
                return;
            }

            const indexLokal = kas.findIndex(
                t => t.id === dataFirebase.id
            );

            if(indexLokal >= 0){
                if(kas[indexLokal].sinkron !== false){
                    kas[indexLokal] = {...dataFirebase, sinkron: true};
                }
            } else {
                kas.push({...dataFirebase, sinkron: true});
            }

        });

        simpanStorage();
        tampilSaldo();
        tampilUtang();
        tampilAset();
        tampilKas();

    } catch (err) {

        console.log("Gagal sinkron Firebase (mungkin offline):", err.message);

    }

}


// KIRIM DATA LOKAL YANG BELUM TERSINKRON KE FIREBASE
async function sinkronKeFirebase(){

    let adaPerubahan = false;

    for(const t of kas){

        if(t.sinkron === false){

            try {

                await setDoc(doc(db, "kas", t.id), t);

                t.sinkron = true;
                adaPerubahan = true;

            } catch (err) {

                console.log("Gagal sinkron kas " + t.id + ":", err.message);

            }

        }

    }

    if(adaPerubahan){
        simpanStorage();
    }

}

// COBA SINKRON OTOMATIS SETIAP KALI KONEKSI INTERNET KEMBALI
window.addEventListener("online", sinkronKeFirebase);


// PROSES ANTRIAN HAPUS: BENAR-BENAR HAPUS DARI FIREBASE
async function prosesAntrianHapus(){

    let sisaAntrian = [];

    for(const id of antrianHapus){

        try {

            await deleteDoc(doc(db, "kas", id));

        } catch (err) {

            console.log("Gagal hapus kas " + id + " di Firebase (mungkin offline):", err.message);
            sisaAntrian.push(id);

        }

    }

    antrianHapus = sisaAntrian;
    simpanAntrianHapus();

}

// COBA PROSES ANTRIAN HAPUS SETIAP KALI KONEKSI INTERNET KEMBALI
window.addEventListener("online", prosesAntrianHapus);


// AGAR BISA DIPANGGIL DARI HTML
window.simpanTransaksiKas = simpanTransaksiKas;
window.transferKas = transferKas;
window.hapusTransaksiKas = hapusTransaksiKas;
window.tampilKas = tampilKas;
window.ubahKategoriKas = ubahKategoriKas;
window.aturPenyusutan = aturPenyusutan;
window.aturBarisPaylaterKas = aturBarisPaylaterKas;
window.editTransaksiKas = editTransaksiKas;
window.batalEditKas = batalEditKas;


// PROSES ANTRIAN HAPUS DULU, BARU AMBIL DATA FIREBASE (HINDARI BALAPAN/RACE CONDITION)
// SETELAH ITU SINKRON YANG BELUM TERKIRIM
prosesAntrianHapus().then(ambilKasFirebase).then(sinkronKeFirebase);
