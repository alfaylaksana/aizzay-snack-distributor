import { db } from "../firebase.js";

import {
collection,
getDocs,
doc,
setDoc,
deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";


// DAFTAR JENIS PLASTIK PACKING (muncul sebagai pilihan saat kategori Plastik dipilih)
// Kalau ada ukuran baru yang sering dibeli, tambahkan di sini.
const JENIS_PLASTIK = [
    "Plastik 13x25x0,10",
    "Standing pouch 12x20",
    "Standing pouch 10x17,5",
    "Standing pouch 9x15"
];


// DAFTAR JENIS BBM (muncul sebagai pilihan saat kategori BBM dipilih)
const JENIS_BBM = [
    "Pertalite",
    "Pertamax"
];

// NAMA BULAN UNTUK KETERANGAN PINJAMAN PAYLATER
const NAMA_BULAN_SINGKAT = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
const NAMA_BULAN_ID = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];

// KATEGORI YANG PUNYA PILIHAN JENIS (dropdown + opsi "Lainnya (ketik sendiri)")
const JENIS_PRESET = {
    plastik: { label: "jenis plastik", daftar: JENIS_PLASTIK },
    bbm: { label: "jenis BBM", daftar: JENIS_BBM }
};


// TANGGAL HARI INI MENURUT JAM DI HP (BUKAN UTC), FORMAT YYYY-MM-DD
function tanggalHariIniLokal(){
    let d = new Date();
    let bln = String(d.getMonth() + 1).padStart(2, "0");
    let tgl = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + bln + "-" + tgl;
}



// DATA KULAKAN (tiap record = 1 sesi belanja, bisa berisi banyak produk)
let belanja = JSON.parse(localStorage.getItem("belanjaAizzay")) || [];

// ANTRIAN ID YANG PERLU DIHAPUS DARI FIREBASE (untuk yang dihapus saat offline)
let antrianHapus = JSON.parse(localStorage.getItem("belanjaHapusAizzay")) || [];

let counterBaris = 0;

// ID KULAKAN YANG SEDANG DIEDIT (null kalau sedang input data baru)
let sedangEditId = null;


// TAMPIL DULUAN DARI LOCAL STORAGE (offline-first)
tampilBelanja();

// ISI DATALIST PRODUK DARI MASTER PRODUK (localStorage bersama modul Produk)
isiDaftarProdukDropdown();

// MUAT DRAFT FORM YANG BELUM SEMPAT DISIMPAN (kalau ada), atau mulai form kosong
muatDraft();

// AUTO-SIMPAN DRAFT TIAP KALI ADA PERUBAHAN DI FORM (biar gak hilang kalau pindah menu)
document
    .querySelector(".form-produk")
    .addEventListener("input", simpanDraft);
document
    .querySelector(".form-produk")
    .addEventListener("change", simpanDraft);

// COBA PROSES ANTRIAN HAPUS YANG MUNGKIN TERTUNDA DARI SESI SEBELUMNYA
prosesAntrianHapus();


// AMBIL ISI FORM SAAT INI JADI SATU OBJEK
function ambilStateForm(){

    let items = [];

    document.querySelectorAll(".baris-item").forEach(baris=>{
        items.push({
            kode: baris.querySelector(".kodeItem").value,
            nama: baris.querySelector(".namaItem").value,
            jumlahBal: baris.querySelector(".jumlahItem").value,
            hargaPerBal: baris.querySelector(".hargaItem").value
        });
    });

    return {
        tanggal: document.getElementById("tanggalBelanja").value,
        supplier: document.getElementById("supplierBelanja").value,
        statusBayar: document.getElementById("statusBayar").value,
        jumlahDibayar: document.getElementById("jumlahDibayar").value,
        kategori: document.getElementById("kategoriBelanja").value,
        catatan: document.getElementById("catatanBelanja").value,
        viaPaylater: document.getElementById("viaPaylater").checked,
        koinDipakai: document.getElementById("koinDipakai").value,
        items: items
    };

}


// SIMPAN DRAFT FORM KE LOCAL STORAGE
function simpanDraft(){
    localStorage.setItem(
        "belanjaDraftAizzay",
        JSON.stringify(ambilStateForm())
    );
}


// HAPUS DRAFT (dipanggil setelah kulakan benar-benar tersimpan)
function hapusDraft(){
    localStorage.removeItem("belanjaDraftAizzay");
}


// MUAT DRAFT KE FORM, KALAU ADA. KALAU TIDAK, MULAI DENGAN 1 BARIS KOSONG
function muatDraft(){

    let draft = JSON.parse(
        localStorage.getItem("belanjaDraftAizzay") || "null"
    );

    document.getElementById("daftarItemInput").innerHTML = "";

    if(!draft){
        tampilPetunjukKategori();
        tambahBarisItem();
        return;
    }

    document.getElementById("tanggalBelanja").value = draft.tanggal || "";
    document.getElementById("supplierBelanja").value = draft.supplier || "";
    document.getElementById("statusBayar").value = draft.statusBayar || "lunas";
    document.getElementById("jumlahDibayar").value = draft.jumlahDibayar || "";
    document.getElementById("kategoriBelanja").value = draft.kategori || "snack";
    document.getElementById("catatanBelanja").value = draft.catatan || "";
    document.getElementById("viaPaylater").checked = !!draft.viaPaylater;
    document.getElementById("koinDipakai").value = draft.koinDipakai || "";

    tampilPetunjukKategori();

    toggleJumlahDibayar();

    if(draft.items && draft.items.length > 0){

        draft.items.forEach(it=>{

            tambahBarisItem();

            let barisTerakhir = document
                .getElementById("daftarItemInput")
                .lastElementChild;

            barisTerakhir.querySelector(".kodeItem").value = it.kode || "";
            barisTerakhir.querySelector(".namaItem").value = it.nama || "";
            barisTerakhir.querySelector(".jumlahItem").value = it.jumlahBal || "";
            barisTerakhir.querySelector(".hargaItem").value = it.hargaPerBal || "";

        });

    } else {
        tambahBarisItem();
    }

    aturSemuaBarisPreset();

}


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
        "belanjaAizzay",
        JSON.stringify(belanja)
    );
}


// AMBIL ITEMS DARI RECORD, KOMPATIBEL DENGAN DATA LAMA (SEBELUM ADA MULTI-ITEM)
function ambilItems(record){

    if(record.items){
        return record.items;
    }

    // Data lama (sebelum dirombak): satu record = satu produk langsung
    if(record.kode){
        return [{
            kode: record.kode,
            nama: record.nama,
            jumlahBal: record.jumlahBal,
            hargaPerBal: record.hargaPerBal,
            subtotal: record.total
        }];
    }

    return [];

}


// ISI DAFTAR SARAN KODE PRODUK DARI MASTER PRODUK
function isiDaftarProdukDropdown(){

    let daftar = document.getElementById("daftarProdukBelanja");

    if(!daftar) return;

    let produkList = JSON.parse(localStorage.getItem("produkAizzay")) || [];

    daftar.innerHTML = "";

    produkList.forEach(p=>{
        daftar.innerHTML += `<option value="${String(p.kode || "").trim()}">${p.nama}</option>`;
    });

}


// TAMBAH BARIS INPUT PRODUK BARU DI FORM
// LABEL TAMPILAN UNTUK KATEGORI BELANJA
function labelKategori(kategori){
    if(kategori === "snack") return "🍿 Snack";
    if(kategori === "plastik") return "🛍️ Plastik";
    if(kategori === "sambal") return "🌶️ Sambal Saset";
    if(kategori === "bbm") return "⛽ BBM";
    if(kategori === "lainlain") return "🔧 Lain-lain";
    return kategori;
}


// ATUR TAMPILAN SATU BARIS ITEM
// - Kategori Plastik / BBM: tampilkan dropdown jenis (Kode disembunyikan). Kolom Nama hanya muncul
//   kalau memilih "Lainnya" atau nama yang tersimpan bukan salah satu jenis di daftar.
// - Kategori lain (kecuali Snack): kolom Nama bisa diketik bebas dengan saran dari nota sebelumnya.
function aturBarisPreset(baris){

    if(!baris) return;

    let kategori = document.getElementById("kategoriBelanja").value;
    let kode = baris.querySelector(".kodeItem");
    let nama = baris.querySelector(".namaItem");
    let pilih = baris.querySelector(".pilihJenis");
    let preset = JENIS_PRESET[kategori];

    // Saran nama barang dari nota sebelumnya (tidak untuk Snack, karena namanya dari Master Produk)
    if(kategori === "snack"){
        nama.removeAttribute("list");
    } else {
        nama.setAttribute("list", "saranNamaBelanja");
    }

    if(!preset){
        pilih.style.display = "none";
        kode.style.display = "";
        nama.style.display = "";
        nama.placeholder = "Nama Produk";
        return;
    }

    // Susun ulang isi dropdown kalau kategorinya berubah
    if(pilih.dataset.kategori !== kategori){
        pilih.innerHTML =
            `<option value="">Pilih ${preset.label}</option>` +
            preset.daftar.map(j => `<option value="${j}">${j}</option>`).join("") +
            `<option value="__lainnya">Lainnya (ketik sendiri)</option>`;
        pilih.dataset.kategori = kategori;
        pilih.value = "";
    }

    kode.style.display = "none";
    pilih.style.display = "";
    nama.placeholder = "Ketik " + preset.label;

    let namaSekarang = nama.value.trim();

    if(preset.daftar.includes(namaSekarang)){
        pilih.value = namaSekarang;
        nama.style.display = "none";
    } else if(namaSekarang){
        pilih.value = "__lainnya";
        nama.style.display = "";
    } else {
        if(pilih.value !== "__lainnya") pilih.value = "";
        nama.style.display = pilih.value === "__lainnya" ? "" : "none";
    }

}


function aturSemuaBarisPreset(){
    document.querySelectorAll(".baris-item").forEach(aturBarisPreset);
}


// SAAT JENIS (PLASTIK / BBM) DIPILIH DI DROPDOWN
function pilihJenisPreset(sel){

    let baris = sel.closest(".baris-item");
    let nama = baris.querySelector(".namaItem");

    if(sel.value === "__lainnya"){
        nama.value = "";
        nama.style.display = "";
        nama.focus();
    } else {
        nama.value = sel.value;
        nama.style.display = "none";
    }

    simpanDraft();

}


// AMANKAN TEKS UNTUK DIPAKAI DI ATRIBUT HTML (value="...")
function escapeAtribut(teks){
    return String(teks).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}


// PERBARUI SARAN KETIK SENDIRI SESUAI KATEGORI YANG DIPILIH:
// - Supplier: yang pernah dipakai di kategori yang sama (paling sering di atas).
//   Untuk selain BBM, "Grosir Lokal" dan "Shopee" tetap tersedia.
// - Nama barang (selain Snack): yang pernah dibeli di kategori yang sama, di luar jenis yang sudah ada di dropdown.
function perbaruiSaranBelanja(){

    let kategori = document.getElementById("kategoriBelanja").value;

    // ----- SUPPLIER -----
    let hitungSupplier = {};

    belanja.forEach(b=>{
        if((b.kategori || "snack") !== kategori) return;
        let s = String(b.supplier || "").trim();
        if(!s) return;
        hitungSupplier[s] = (hitungSupplier[s] || 0) + 1;
    });

    let daftarSupplier = Object.keys(hitungSupplier)
        .sort((a, c)=> hitungSupplier[c] - hitungSupplier[a]);

    if(kategori !== "bbm"){
        ["Grosir Lokal", "Shopee"].forEach(s=>{
            if(!daftarSupplier.includes(s)) daftarSupplier.push(s);
        });
    }

    let dlSupplier = document.getElementById("daftarSupplier");
    if(dlSupplier){
        dlSupplier.innerHTML = daftarSupplier
            .map(s => `<option value="${escapeAtribut(s)}">`)
            .join("");
    }

    let inputSupplier = document.getElementById("supplierBelanja");
    if(inputSupplier){
        inputSupplier.placeholder = kategori === "bbm"
            ? "SPBU / Pom (ketik sendiri)"
            : "Supplier";
    }

    // ----- NAMA BARANG -----
    let dlNama = document.getElementById("saranNamaBelanja");

    if(!dlNama){
        dlNama = document.createElement("datalist");
        dlNama.id = "saranNamaBelanja";
        document.body.appendChild(dlNama);
    }

    let hitungNama = {};
    let sudahAda = (JENIS_PRESET[kategori] ? JENIS_PRESET[kategori].daftar : []);

    if(kategori !== "snack"){

        belanja.forEach(b=>{

            if((b.kategori || "snack") !== kategori) return;

            ambilItems(b).forEach(it=>{
                let n = String(it.nama || "").trim();
                if(!n || sudahAda.includes(n)) return;
                hitungNama[n] = (hitungNama[n] || 0) + 1;
            });

        });

    }

    dlNama.innerHTML = Object.keys(hitungNama)
        .sort((a, c)=> hitungNama[c] - hitungNama[a])
        .slice(0, 40)
        .map(n => `<option value="${escapeAtribut(n)}">`)
        .join("");

}


// TEKS PLACEHOLDER JUMLAH & HARGA SESUAI KATEGORI
function placeholderKategori(kategori){
    if(kategori === "snack") return { jumlah: "Bal", harga: "Harga/Bal" };
    if(kategori === "bbm") return { jumlah: "Liter", harga: "Harga/Liter" };
    return { jumlah: "Jumlah", harga: "Harga Satuan" };
}


// TAMPIL PETUNJUK SESUAI KATEGORI BELANJA YANG DIPILIH
function tampilPetunjukKategori(){

    let kategori = document.getElementById("kategoriBelanja").value;
    let petunjuk = document.getElementById("petunjukKategori");

    if(kategori === "snack"){
        petunjuk.textContent = "Isi Kode (dari Master Produk), Nama, Bal, Harga/Bal seperti biasa.";
    } else if(kategori === "bbm"){
        petunjuk.textContent = "Pilih jenis BBM (Pertalite / Pertamax), lalu isi Liter dan Harga per liter. Supplier diisi nama pom (ketik sendiri, nanti muncul sebagai saran).";
    } else if(kategori === "plastik"){
        petunjuk.textContent = "Pilih jenis plastik, lalu isi Jumlah dan Harga satuan. Pilih 'Lainnya' untuk ukuran yang belum ada di daftar.";
    } else if(kategori === "sambal"){
        petunjuk.textContent = "Kode boleh dikosongkan. Isi Nama (misal: Sambal saset), Jumlah, dan Harga satuan. Nama yang pernah dibeli muncul sebagai saran.";
    } else {
        petunjuk.textContent = "Kode boleh dikosongkan. Isi Nama (misal: Lakban / Gunting), Jumlah, dan Harga satuan. Nama yang pernah dibeli muncul sebagai saran.";
    }

    // Update placeholder baris-baris item yang sudah terlanjur ada di form
    let placeholderJumlah = placeholderKategori(kategori).jumlah;
    let placeholderHarga = placeholderKategori(kategori).harga;

    document.querySelectorAll(".baris-item").forEach(baris=>{
        baris.querySelector(".jumlahItem").placeholder = placeholderJumlah;
        baris.querySelector(".hargaItem").placeholder = placeholderHarga;
    });

    perbaruiSaranBelanja();
    aturSemuaBarisPreset();

}


function tambahBarisItem(){

    counterBaris++;

    let idBaris = "baris" + counterBaris;

    let kategori = document.getElementById("kategoriBelanja")
        ? document.getElementById("kategoriBelanja").value
        : "snack";

    let placeholderJumlah = placeholderKategori(kategori).jumlah;
    let placeholderHarga = placeholderKategori(kategori).harga;

    let html = `
    <div class="baris-item" id="${idBaris}">
        <input list="daftarProdukBelanja" class="kodeItem" placeholder="Kode" onchange="isiNamaOtomatisBaris(this)">
        <select class="pilihJenis" style="display:none" onchange="pilihJenisPreset(this)"></select>
        <input class="namaItem" placeholder="Nama Produk">
        <input class="jumlahItem" type="number" step="0.1" placeholder="${placeholderJumlah}">
        <input class="hargaItem" type="number" placeholder="${placeholderHarga}">
        <button onclick="hapusBarisItem('${idBaris}')">🗑️</button>
    </div>
    `;

    document
        .getElementById("daftarItemInput")
        .insertAdjacentHTML("beforeend", html);

    aturBarisPreset(document.getElementById(idBaris));

    simpanDraft();

}


// HAPUS SATU BARIS INPUT PRODUK
function hapusBarisItem(idBaris){

    let el = document.getElementById(idBaris);

    if(el) el.remove();

    simpanDraft();

}


// OTOMATIS ISI NAMA PRODUK KALAU KODE COCOK DENGAN MASTER PRODUK (per baris)
function isiNamaOtomatisBaris(inputKode){

    let kode = inputKode.value.trim().toUpperCase();

    let produkList = JSON.parse(localStorage.getItem("produkAizzay")) || [];

    let ditemukan = produkList.find(p => String(p.kode || "").trim() === kode);

    let baris = inputKode.closest(".baris-item");

    if(ditemukan && baris){
        baris.querySelector(".namaItem").value = ditemukan.nama;
    }

}


// TAMPIL/SEMBUNYIKAN KOLOM JUMLAH DIBAYAR SESUAI STATUS BAYAR
function toggleJumlahDibayar(){

    let status = document.getElementById("statusBayar").value;
    let kolom = document.getElementById("jumlahDibayar");

    kolom.style.display = (status === "cicilan") ? "block" : "none";

    // Pilihan PayLater hanya relevan untuk nota yang Lunas
    let barisPaylater = document.getElementById("barisPaylater");
    if(barisPaylater){
        barisPaylater.style.display = (status === "lunas") ? "block" : "none";
        if(status !== "lunas"){
            document.getElementById("viaPaylater").checked = false;
        }
    }

}


// AMBIL DATA FIREBASE (sinkron di belakang layar)
async function ambilBelanjaFirebase(){

    try {

        const snapshot = await getDocs(
            collection(db,"belanja")
        );

        snapshot.forEach((dok)=>{

            const dataFirebase = dok.data();

            // Lewati kalau record ini sedang menunggu dihapus
            if(antrianHapus.includes(dataFirebase.id)) return;

            const indexLokal = belanja.findIndex(
                b => b.id === dataFirebase.id
            );

            if(indexLokal >= 0){
                if(belanja[indexLokal].sinkron !== false){
                    belanja[indexLokal] = {...dataFirebase, sinkron:true};
                }
            } else {
                belanja.push({...dataFirebase, sinkron:true});
            }

        });

        simpanStorage();
        tampilBelanja();

        sinkronPinjamanPayLater();

    } catch (err) {

        console.log("Gagal sinkron Firebase belanja (mungkin offline):", err.message);

    }

}


// KIRIM DATA LOKAL YANG BELUM TERSINKRON KE FIREBASE
async function sinkronKeFirebase(){

    let adaPerubahan = false;

    for(const b of belanja){

        if(b.sinkron === false){

            try {

                await setDoc(doc(db,"belanja",b.id), b);

                b.sinkron = true;
                adaPerubahan = true;

            } catch (err) {

                console.log("Gagal sinkron belanja " + b.id + ":", err.message);

            }

        }

    }

    if(adaPerubahan){
        simpanStorage();
    }

}

// COBA SINKRON OTOMATIS SETIAP KALI KONEKSI INTERNET KEMBALI
window.addEventListener("online", sinkronKeFirebase);


// TAMPIL RIWAYAT KULAKAN (dikelompokkan per bulan, bulan berjalan terbuka)
function tampilBelanja(data = belanja){

    let area = document.getElementById("daftarBelanja");

    if(!area) return;

    let judul = document.getElementById("judulRiwayatBelanja");
    if(judul){
        judul.textContent = "Riwayat Kulakan (" + belanja.length + " data)";
    }

    area.innerHTML = "";

    let urut = [...data].sort((a, b) => {
        return new Date(b.tanggal) - new Date(a.tanggal);
    });

    // Kelompokkan per bulan (key: "YYYY-MM", urutan tetap terjaga karena urut sudah terurut tanggal terbaru)
    let kelompok = {};

    urut.forEach((b)=>{

        let tgl = b.tanggal ? new Date(b.tanggal) : null;

        let key = tgl
            ? tgl.getFullYear() + "-" + String(tgl.getMonth() + 1).padStart(2, "0")
            : "tanpa-tanggal";

        let label = tgl
            ? tgl.toLocaleDateString("id-ID", { month: "long", year: "numeric" })
            : "Tanpa Tanggal";

        if(!kelompok[key]){
            kelompok[key] = { label: label, items: [] };
        }

        kelompok[key].items.push(b);

    });

    let sekarang = new Date();
    let keyBulanIni = sekarang.getFullYear() + "-" + String(sekarang.getMonth() + 1).padStart(2, "0");

    Object.keys(kelompok).forEach((key)=>{

        let grup = kelompok[key];

        let htmlKartu = grup.items.map((b)=>{

            let indexAsli = belanja.indexOf(b);

            let items = ambilItems(b);

            let kelasBayar = b.statusBayar === "lunas"
                ? "bayar-lunas"
                : b.statusBayar === "cicilan"
                    ? "bayar-cicilan"
                    : "bayar-hutang";

            let satuan = (!b.kategori || b.kategori === "snack") ? "bal" : "";

            let htmlItems = items.map(it => `
                <div class="item-produk">
                ${it.kode ? it.kode + " - " : ""}${it.nama || ""} :
                ${it.jumlahBal || 0}${satuan ? " " + satuan : ""} &times;
                Rp ${Number(it.hargaPerBal || 0).toLocaleString()}
                = Rp ${Number(it.subtotal || (it.jumlahBal*it.hargaPerBal) || 0).toLocaleString()}
                </div>
            `).join("");

            return `

            <div class="card">

                <h3>${formatTanggalID(b.tanggal)}</h3>

                ${b.kategori ? `<span class="label-kategori label-${b.kategori}">${labelKategori(b.kategori)}</span>` : ""}

                <b>${b.supplier || ""}</b>

                ${htmlItems}

                <p>
                Total : Rp ${Number(b.total || 0).toLocaleString()}
                </p>

                <p>
                Status :
                <span class="${kelasBayar}">
                ${b.statusBayar || ""}
                </span>
                ${b.viaPaylater ? penandaPayLaterNota(b) : ""}
                </p>

                ${b.koinDipakai > 0
                    ? `<p>🪙 Koin dipakai : ${Number(b.koinDipakai).toLocaleString()}</p>`
                    : ""
                }

                ${b.sisaHutang > 0
                    ? `<p>Sisa Hutang : Rp ${Number(b.sisaHutang).toLocaleString()}</p>`
                    : ""
                }

                <span class="sinkron-badge">
                ${b.sinkron === false ? "🟡" : "🟢"}
                </span>

                <button class="btn-icon" onclick="editBelanja(${indexAsli})">
                ✏️
                </button>

                ${b.statusBayar !== "lunas"
                    ? `<button class="btn-icon" onclick="lunasBelanja(${indexAsli})">✅</button>`
                    : ""
                }

                <button class="btn-icon" onclick="hapusBelanja(${indexAsli})">
                🗑️
                </button>

            </div>

            `;

        }).join("");

        let terbuka = (key === keyBulanIni) ? "open" : "";

        area.innerHTML += `

        <details class="bulan-group" ${terbuka}>
            <summary>${grup.label} <span class="jumlah-bulan">(${grup.items.length})</span></summary>
            <div class="bulan-isi">
                ${htmlKartu}
            </div>
        </details>

        `;

    });

}


// CARI KULAKAN (berdasar supplier atau salah satu produk di dalamnya)
function cariBelanja(){

    let kata = document
        .getElementById("cariBelanja")
        .value
        .toLowerCase();

    let hasil = belanja.filter(b => {

        if((b.supplier || "").toLowerCase().includes(kata)) return true;

        let items = ambilItems(b);

        return items.some(it =>
            (it.nama || "").toLowerCase().includes(kata) ||
            (it.kode || "").toLowerCase().includes(kata)
        );

    });

    tampilBelanja(hasil);

}


// CATAT/PERBARUI/HAPUS ENTRI KAS OTOMATIS YANG TERKAIT SATU KULAKAN
// (dipanggil ulang tiap ada perubahan jumlahDibayar - entri lama yang terkait
// sumberId yang sama otomatis diganti, bukan ditambah dobel)
// CATAT/PERBARUI/HAPUS ENTRI KAS OTOMATIS TERKAIT SATU TRANSAKSI BELANJA
// LANGSUNG DIEKSEKUSI KE FIREBASE SAAT ITU JUGA (tidak menunggu menu Kas dibuka)
async function catatKasOtomatis(sumberModul, sumberId, kasKey, jenis, nominal, catatan, tanggalTransaksi){

    let kas = JSON.parse(localStorage.getItem("kasAizzay")) || [];

    let lama = kas.filter(t => t.sumber === sumberModul && t.sumberId === sumberId);

    if(lama.length > 0){
        kas = kas.filter(t => !(t.sumber === sumberModul && t.sumberId === sumberId));
        localStorage.setItem("kasAizzay", JSON.stringify(kas));
    }

    for(const t of lama){
        try {
            await deleteDoc(doc(db, "kas", t.id));
        } catch (err) {
            let antrianHapusKas = JSON.parse(localStorage.getItem("kasHapusAizzay")) || [];
            antrianHapusKas.push(t.id);
            localStorage.setItem("kasHapusAizzay", JSON.stringify(antrianHapusKas));
            console.log("Gagal hapus kas " + t.id + " langsung (mungkin offline), dimasukkan antrian:", err.message);
        }
    }

    if(nominal > 0){

        let entriBaru = {
            id: Date.now() + "_" + Math.random().toString(36).slice(2),
            tanggal: tanggalTransaksi || tanggalHariIniLokal(),
            kas: kasKey,
            jenis: jenis,
            nominal: nominal,
            catatan: catatan,
            sumber: sumberModul,
            sumberId: sumberId,
            sinkron: false
        };

        kas.push(entriBaru);
        localStorage.setItem("kasAizzay", JSON.stringify(kas));

        try {
            await setDoc(doc(db, "kas", entriBaru.id), entriBaru);
            let kasTerkini = JSON.parse(localStorage.getItem("kasAizzay")) || [];
            let idx = kasTerkini.findIndex(k => k.id === entriBaru.id);
            if(idx >= 0){
                kasTerkini[idx].sinkron = true;
                localStorage.setItem("kasAizzay", JSON.stringify(kasTerkini));
            }
        } catch (err) {
            console.log("Gagal kirim kas " + entriBaru.id + " langsung (mungkin offline), akan disinkron nanti dari menu Kas:", err.message);
        }

    }

}


// SALDO KOIN SHOPEE (dari data Kas: entri dengan kas "koin")
function hitungSaldoKoin(){

    let kas = JSON.parse(localStorage.getItem("kasAizzay")) || [];

    return kas
        .filter(t => t.kas === "koin")
        .reduce((jumlah, t)=>{
            let n = Number(t.nominal || 0);
            return t.jenis === "masuk" ? jumlah + n : jumlah - n;
        }, 0);

}


// KOIN YANG SEBELUMNYA SUDAH DIPAKAI OLEH SATU NOTA (untuk validasi saat edit)
function koinLamaNota(sumberId){

    let kas = JSON.parse(localStorage.getItem("kasAizzay")) || [];

    return kas
        .filter(t => t.sumber === "belanja-koin" && t.sumberId === sumberId && t.kas === "koin" && t.jenis === "keluar")
        .reduce((jumlah, t) => jumlah + Number(t.nominal || 0), 0);

}


// CATAT/PERBARUI/HAPUS PEMAKAIAN KOIN SATU NOTA DI KAS
// Dua entri: koin keluar (dompet Koin) + "Bonus Koin" masuk (Kas Usaha),
// supaya kas rupiah hanya berkurang sebesar bagian tunai. Koin 0 = hapus entrinya.
async function catatKoinBelanja(sumberId, koin, tanggal, catatan){

    let kas = JSON.parse(localStorage.getItem("kasAizzay")) || [];

    let lama = kas.filter(t => t.sumber === "belanja-koin" && t.sumberId === sumberId);

    if(lama.length > 0){
        kas = kas.filter(t => !(t.sumber === "belanja-koin" && t.sumberId === sumberId));
        localStorage.setItem("kasAizzay", JSON.stringify(kas));
    }

    for(const t of lama){
        try {
            await deleteDoc(doc(db, "kas", t.id));
        } catch (err) {
            let antrianHapusKas = JSON.parse(localStorage.getItem("kasHapusAizzay")) || [];
            antrianHapusKas.push(t.id);
            localStorage.setItem("kasHapusAizzay", JSON.stringify(antrianHapusKas));
            console.log("Gagal hapus kas koin " + t.id + " langsung (mungkin offline), dimasukkan antrian:", err.message);
        }
    }

    if(!(koin > 0)) return;

    let dasar = {
        tanggal: tanggal || tanggalHariIniLokal(),
        nominal: koin,
        sumber: "belanja-koin",
        sumberId: sumberId,
        sinkron: false
    };

    let entriBaru = [
        Object.assign({
            id: Date.now() + "_" + Math.random().toString(36).slice(2),
            kas: "koin",
            jenis: "keluar",
            catatan: "Koin dipakai - " + catatan
        }, dasar),
        Object.assign({
            id: Date.now() + "_" + Math.random().toString(36).slice(2),
            kas: "usaha",
            jenis: "masuk",
            catatan: "Bonus Koin Shopee - " + catatan
        }, dasar)
    ];

    kas = JSON.parse(localStorage.getItem("kasAizzay")) || [];
    entriBaru.forEach(e => kas.push(e));
    localStorage.setItem("kasAizzay", JSON.stringify(kas));

    for(const e of entriBaru){
        try {
            await setDoc(doc(db, "kas", e.id), e);
            let kasTerkini = JSON.parse(localStorage.getItem("kasAizzay")) || [];
            let idx = kasTerkini.findIndex(k => k.id === e.id);
            if(idx >= 0){
                kasTerkini[idx].sinkron = true;
                localStorage.setItem("kasAizzay", JSON.stringify(kasTerkini));
            }
        } catch (err) {
            console.log("Gagal kirim kas koin " + e.id + " langsung (mungkin offline), akan disinkron nanti dari menu Kas:", err.message);
        }
    }

}


// PINJAMAN PAYLATER BULANAN
// Satu entri Kas "Pinjaman masuk" per SIKLUS TAGIHAN (tanggal 21 s.d. 20), id tetap: paylater_YYYY-MM
// (YYYY-MM = bulan tempat siklus berakhir). Nominalnya selalu dihitung ulang dari semua nota Lunas yang
// dicentang "Dibayar lewat PayLater" di siklus itu. Aman dipanggil berulang.

// SIKLUS TAGIHAN PAYLATER: tanggal 21 s.d. tanggal 20 bulan berikutnya.
// Kunci siklus = bulan tempat siklus BERAKHIR (YYYY-MM). Contoh: 05-12-2026 -> "2026-12" (21 Nov - 20 Des),
// 21-12-2026 -> "2027-01" (21 Des - 20 Jan).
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

function infoSiklusPayLater(kunci){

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
        label: "PayLater Usaha (" + awal + " - " + akhir + ")",
        tanggalAkhir: kunci + "-20"
    };

}


// STATUS TAGIHAN SATU SIKLUS PAYLATER (dari entri Kas pinjamannya dan cicilan yang menunjuk ke sana)
function statusSiklusPayLater(kunci){

    let kas = JSON.parse(localStorage.getItem("kasAizzay")) || [];
    let id = "paylater_" + kunci;
    let pinjaman = kas.find(t => t.id === id);

    if(!pinjaman) return null;

    let terbayar = kas
        .filter(t => t.utangId === id)
        .reduce((jumlah, t)=>{
            let n = Number(t.nominal || 0);
            if(t.kategori === "cicilan"){
                let bunga = Math.min(Math.max(Number(t.bunga || 0), 0), n);
                return jumlah + (n - bunga);
            }
            if(t.kategori === "cicilan-pokok") return jumlah + n;
            return jumlah;
        }, 0);

    let nominal = Number(pinjaman.nominal || 0);

    return { nominal: nominal, sisa: nominal - terbayar };

}


// PENANDA PAYLATER DI KARTU NOTA BELANJA
function penandaPayLaterNota(b){

    let st = statusSiklusPayLater(kunciSiklusPayLater(b.tanggal));

    if(!st) return " 💳 PayLater";

    if(st.sisa <= 0){
        return ` <b style="color:#1e8449;">💳 ✅ Tagihan lunas</b>`;
    }

    return ` <b style="color:#b9770e;">💳 ⏳ Tagihan belum lunas</b>`;

}


async function sinkronPinjamanPayLater(){

    let kas = JSON.parse(localStorage.getItem("kasAizzay")) || [];

    // Total PayLater per bulan dari nota
    let totalBulan = {};

    belanja.forEach(n=>{
        if(!n.viaPaylater || n.statusBayar !== "lunas" || !n.tanggal) return;
        let bulan = kunciSiklusPayLater(n.tanggal);
        // Tagihan PayLater = total nota dikurangi koin yang dipakai
        totalBulan[bulan] = (totalBulan[bulan] || 0) + Number(n.total || 0) - Number(n.koinDipakai || 0);
    });

    // Gabungkan dengan bulan yang sudah punya entri PayLater di Kas (bisa perlu dikosongkan/dihapus)
    let semuaBulan = new Set(Object.keys(totalBulan));
    kas.filter(t => String(t.id).startsWith("paylater_")).forEach(t => semuaBulan.add(t.sumberId));

    let perluKirim = [];
    let perluHapus = [];

    semuaBulan.forEach(bulan=>{

        let id = "paylater_" + bulan;
        let total = totalBulan[bulan] || 0;
        let entri = kas.find(t => t.id === id);
        let adaCicilan = kas.some(t => t.utangId === id);

        let siklus = infoSiklusPayLater(bulan);
        let catatan = siklus.label;

        if(total > 0 || (entri && adaCicilan)){

            if(!entri){
                entri = {
                    id: id,
                    tanggal: siklus.tanggalAkhir,
                    kas: "usaha",
                    jenis: "masuk",
                    nominal: total,
                    catatan: catatan,
                    sumber: "paylater",
                    sumberId: bulan,
                    kategori: "pinjaman",
                    sinkron: false
                };
                kas.push(entri);
                perluKirim.push(id);
            } else if(Number(entri.nominal) !== total || entri.catatan !== catatan || entri.tanggal !== siklus.tanggalAkhir){
                entri.nominal = total;
                entri.catatan = catatan;
                entri.tanggal = siklus.tanggalAkhir;
                entri.sinkron = false;
                perluKirim.push(id);
            }

        } else if(entri){

            // Tidak ada lagi nota PayLater di bulan itu dan belum ada cicilan: hapus entri pinjamannya
            kas = kas.filter(t => t.id !== id);
            perluHapus.push(id);

        }

    });

    if(perluKirim.length === 0 && perluHapus.length === 0) return;

    localStorage.setItem("kasAizzay", JSON.stringify(kas));

    // Kirim ke Firebase (kalau gagal/offline, sinkron:false akan dikirim dari menu Kas nanti)
    for(const id of perluKirim){

        let entri = kas.find(t => t.id === id);
        if(!entri) continue;

        try {

            await setDoc(doc(db, "kas", id), entri);

            let kasTerkini = JSON.parse(localStorage.getItem("kasAizzay")) || [];
            let idx = kasTerkini.findIndex(k => k.id === id);

            if(idx >= 0 && Number(kasTerkini[idx].nominal) === Number(entri.nominal)){
                kasTerkini[idx].sinkron = true;
                localStorage.setItem("kasAizzay", JSON.stringify(kasTerkini));
            }

        } catch (err) {
            console.log("Gagal kirim pinjaman PayLater " + id + " langsung (mungkin offline), akan disinkron nanti dari menu Kas:", err.message);
        }

    }

    for(const id of perluHapus){

        try {
            await deleteDoc(doc(db, "kas", id));
        } catch (err) {
            let antrianHapusKas = JSON.parse(localStorage.getItem("kasHapusAizzay")) || [];
            antrianHapusKas.push(id);
            localStorage.setItem("kasHapusAizzay", JSON.stringify(antrianHapusKas));
            console.log("Gagal hapus pinjaman PayLater " + id + " langsung (mungkin offline), dimasukkan antrian:", err.message);
        }

    }

}


// SIMPAN KULAKAN (dengan banyak item produk sekaligus)
function simpanKulakan(){

    let tanggal = document.getElementById("tanggalBelanja").value;
    let supplier = document.getElementById("supplierBelanja").value;
    let statusBayar = document.getElementById("statusBayar").value;
    let kategori = document.getElementById("kategoriBelanja").value;

    let barisItem = document.querySelectorAll(".baris-item");

    let items = [];

    barisItem.forEach(baris=>{

        let kode = baris.querySelector(".kodeItem").value.trim().toUpperCase();
        let nama = baris.querySelector(".namaItem").value;
        let jumlahBal = Number(baris.querySelector(".jumlahItem").value);
        let hargaPerBal = Number(baris.querySelector(".hargaItem").value);

        // Untuk kategori Snack: kode wajib. Untuk Plastik/Sambal/BBM/Lain-lain: kode boleh kosong, cukup Nama+Jumlah+Harga
        let syaratTerpenuhi = kategori === "snack"
            ? (kode && jumlahBal && hargaPerBal)
            : (nama && jumlahBal && hargaPerBal);

        if(syaratTerpenuhi){
            items.push({
                kode: kode,
                nama: nama,
                jumlahBal: jumlahBal,
                hargaPerBal: hargaPerBal,
                subtotal: jumlahBal * hargaPerBal
            });
        }

    });

    if(!tanggal || !supplier || items.length === 0){
        alert(
            kategori === "snack"
                ? "Tanggal, Supplier, dan minimal 1 produk (kode, jumlah bal, harga) wajib diisi"
                : "Tanggal, Supplier, dan minimal 1 barang (nama, jumlah, harga) wajib diisi"
        );
        return;
    }

    let total = items.reduce((jumlah, it) => jumlah + it.subtotal, 0);

    let koinDipakai = Number(document.getElementById("koinDipakai").value) || 0;

    if(koinDipakai < 0 || !Number.isInteger(koinDipakai)){
        alert("Koin dipakai harus angka bulat");
        return;
    }

    if(koinDipakai > 0){

        if(statusBayar !== "lunas"){
            alert("Koin hanya bisa dipakai untuk nota berstatus Lunas (boleh lewat PayLater)");
            return;
        }

        if(koinDipakai > total){
            alert("Koin dipakai tidak boleh lebih besar dari total belanja");
            return;
        }

        let tersedia = hitungSaldoKoin() + (sedangEditId ? koinLamaNota(sedangEditId) : 0);

        if(koinDipakai > tersedia){
            alert("Saldo koin tidak cukup (tersedia " + tersedia.toLocaleString("id-ID") + "). Koreksi saldo koin di menu Kas kalau beda dengan Shopee");
            return;
        }

    }

    let jumlahDibayar = 0;
    let sisaHutang = 0;

    if(statusBayar === "lunas"){
        jumlahDibayar = total;
        sisaHutang = 0;
    } else if(statusBayar === "hutang"){
        jumlahDibayar = 0;
        sisaHutang = total;
    } else if(statusBayar === "cicilan"){
        jumlahDibayar = Number(
            document.getElementById("jumlahDibayar").value
        ) || 0;
        sisaHutang = total - jumlahDibayar;
    }

    let data = {

        id: sedangEditId || (Date.now() + "_" + Math.random().toString(36).slice(2)),

        tanggal: tanggal,

        supplier: supplier,

        kategori: kategori,

        items: items,

        total: total,

        statusBayar: statusBayar,

        jumlahDibayar: jumlahDibayar,

        sisaHutang: sisaHutang,

        catatan: document.getElementById("catatanBelanja").value,

        sinkron: false

    };

    if(koinDipakai > 0){
        data.koinDipakai = koinDipakai;
    }

    // Hanya disimpan kalau dicentang (Firestore menolak nilai undefined)
    if(statusBayar === "lunas" && document.getElementById("viaPaylater").checked){
        data.viaPaylater = true;
    }

    belanja.push(data);

    simpanStorage();

    let labelJenisBelanja =
        kategori === "snack" ? "Kulakan" :
        kategori === "plastik" ? "Belanja Plastik" :
        kategori === "sambal" ? "Belanja Sambal Saset" :
        kategori === "bbm" ? "Belanja BBM" :
        "Belanja Lain-lain";

    // Pinjaman PayLater bulanan dihitung ulang SETELAH entri Kas belanja selesai ditulis
    // (supaya dua penulisan ke localStorage Kas tidak saling menimpa)
    catatKasOtomatis(
        "belanja",
        data.id,
        "usaha",
        "keluar",
        data.jumlahDibayar,
        labelJenisBelanja + " " + data.supplier + " (" + formatTanggalID(data.tanggal) + ")",
        data.tanggal
    ).then(() => catatKoinBelanja(
        data.id,
        koinDipakai,
        data.tanggal,
        labelJenisBelanja + " " + data.supplier
    )).then(() => sinkronPinjamanPayLater());

    tampilBelanja();

    alert(
        "Kulakan berhasil dicatat (" + items.length + " produk).\n" +
        "Total kulakan tersimpan sekarang: " + belanja.length
    );

    // RESET FORM
    hapusDraft();
    sedangEditId = null;
    document.getElementById("tanggalBelanja").value = "";
    document.getElementById("supplierBelanja").value = "";
    document.getElementById("catatanBelanja").value = "";
    document.getElementById("statusBayar").value = "lunas";
    document.getElementById("viaPaylater").checked = false;
    document.getElementById("koinDipakai").value = "";
    toggleJumlahDibayar();
    document.getElementById("daftarItemInput").innerHTML = "";
    tambahBarisItem();
    perbaruiSaranBelanja();

    sinkronKeFirebase();

}


// EDIT KULAKAN
function editBelanja(index){

    let b = belanja[index];

    sedangEditId = b.id;

    document.getElementById("tanggalBelanja").value = b.tanggal || "";
    document.getElementById("supplierBelanja").value = b.supplier || "";
    document.getElementById("statusBayar").value = b.statusBayar || "lunas";
    document.getElementById("jumlahDibayar").value = b.jumlahDibayar || "";
    document.getElementById("kategoriBelanja").value = b.kategori || "snack";
    document.getElementById("catatanBelanja").value = b.catatan || "";
    document.getElementById("viaPaylater").checked = !!b.viaPaylater;
    document.getElementById("koinDipakai").value = b.koinDipakai || "";

    toggleJumlahDibayar();
    tampilPetunjukKategori();

    // Muat ulang baris-baris item sesuai data
    document.getElementById("daftarItemInput").innerHTML = "";

    let items = ambilItems(b);

    items.forEach(it=>{

        tambahBarisItem();

        let barisTerakhir = document
            .getElementById("daftarItemInput")
            .lastElementChild;

        barisTerakhir.querySelector(".kodeItem").value = it.kode || "";
        barisTerakhir.querySelector(".namaItem").value = it.nama || "";
        barisTerakhir.querySelector(".jumlahItem").value = it.jumlahBal || "";
        barisTerakhir.querySelector(".hargaItem").value = it.hargaPerBal || "";

    });

    if(items.length === 0){
        tambahBarisItem();
    }

    aturSemuaBarisPreset();

    belanja.splice(index,1);

    simpanStorage();

    tampilBelanja();

    alert("Silakan ubah data lalu tekan Simpan Kulakan");

}


// HAPUS SATU KULAKAN (lokal + Firebase)
function hapusBelanja(index){

    let b = belanja[index];

    let konfirmasi = confirm(
        "Yakin hapus kulakan tanggal " + formatTanggalID(b.tanggal) + " (" + b.supplier + ")?"
    );

    if(!konfirmasi) return;

    // Hapus dari lokal dulu, biar langsung hilang dari layar
    belanja.splice(index, 1);
    simpanStorage();
    tampilBelanja();

    // Hapus juga entri Kas otomatis yang terkait kulakan ini
    catatKasOtomatis("belanja", b.id, "usaha", "keluar", 0, "")
        .then(() => catatKoinBelanja(b.id, 0))
        .then(() => sinkronPinjamanPayLater());

    // Masukkan ke antrian hapus Firebase, biar tidak ketarik lagi saat sinkron
    antrianHapus.push(b.id);
    simpanAntrianHapus();

    prosesAntrianHapus();

}


// SIMPAN ANTRIAN HAPUS KE LOCAL STORAGE
function simpanAntrianHapus(){
    localStorage.setItem(
        "belanjaHapusAizzay",
        JSON.stringify(antrianHapus)
    );
}


// PROSES ANTRIAN HAPUS: BENAR-BENAR HAPUS DARI FIREBASE
async function prosesAntrianHapus(){

    let sisaAntrian = [];

    for(const id of antrianHapus){

        try {

            await deleteDoc(doc(db,"belanja",id));

        } catch (err) {

            console.log("Gagal hapus belanja " + id + " di Firebase (mungkin offline):", err.message);
            sisaAntrian.push(id); // coba lagi nanti

        }

    }

    antrianHapus = sisaAntrian;
    simpanAntrianHapus();

}

// COBA PROSES ANTRIAN HAPUS SETIAP KALI KONEKSI INTERNET KEMBALI
window.addEventListener("online", prosesAntrianHapus);


// TANDAI LUNAS
function lunasBelanja(index){

    belanja[index].statusBayar = "lunas";
    belanja[index].jumlahDibayar = belanja[index].total;
    belanja[index].sisaHutang = 0;
    belanja[index].sinkron = false;

    simpanStorage();

    let labelJenisPelunasan =
        belanja[index].kategori === "snack" || !belanja[index].kategori ? "Pelunasan kulakan" :
        belanja[index].kategori === "plastik" ? "Pelunasan belanja plastik" :
        belanja[index].kategori === "sambal" ? "Pelunasan belanja sambal saset" :
        belanja[index].kategori === "bbm" ? "Pelunasan belanja BBM" :
        "Pelunasan belanja lain-lain";

    catatKasOtomatis(
        "belanja",
        belanja[index].id,
        "usaha",
        "keluar",
        belanja[index].jumlahDibayar,
        labelJenisPelunasan + " " + belanja[index].supplier + " (" + formatTanggalID(belanja[index].tanggal) + ")"
    );

    tampilBelanja();

    alert("Kulakan ditandai lunas");

    sinkronKeFirebase();

}


// TAMPIL/SEMBUNYIKAN REKAP PER PRODUK (BULAN BERJALAN)
function toggleRekap(){

    let box = document.getElementById("rekapBelanja");

    if(box.style.display === "block"){
        box.style.display = "none";
        return;
    }

    let sekarang = new Date();
    let bulanIni = sekarang.getMonth();
    let tahunIni = sekarang.getFullYear();

    let rekap = {}; // { kode: { nama, totalBal, totalUang } }
    let grandTotal = 0;

    belanja.forEach(b=>{

        if(!b.tanggal) return;

        let tgl = new Date(b.tanggal);

        if(tgl.getMonth() !== bulanIni || tgl.getFullYear() !== tahunIni) return;

        let items = ambilItems(b);

        items.forEach(it=>{

            if(!it.kode) return;

            let subtotal = Number(
                it.subtotal || (it.jumlahBal * it.hargaPerBal) || 0
            );

            if(!rekap[it.kode]){
                rekap[it.kode] = { nama: it.nama, totalBal: 0, totalUang: 0 };
            }

            rekap[it.kode].totalBal += Number(it.jumlahBal || 0);
            rekap[it.kode].totalUang += subtotal;

            grandTotal += subtotal;

        });

    });

    let namaBulan = sekarang.toLocaleDateString("id-ID", { month:"long", year:"numeric" });

    let baris = Object.keys(rekap).map(kode => `
        <tr>
            <td>${kode}</td>
            <td>${rekap[kode].nama}</td>
            <td>${rekap[kode].totalBal} bal</td>
            <td>Rp ${rekap[kode].totalUang.toLocaleString()}</td>
        </tr>
    `).join("");

    if(!baris){
        baris = `<tr><td colspan="4">Belum ada data kulakan bulan ini</td></tr>`;
    }

    box.innerHTML = `
        <b>Rekap Kulakan - ${namaBulan}</b>
        <table>
        <tr><th>Kode</th><th>Nama</th><th>Total Bal</th><th>Total Belanja</th></tr>
        ${baris}
        <tr>
            <td colspan="3"><b>TOTAL SEMUA</b></td>
            <td><b>Rp ${grandTotal.toLocaleString()}</b></td>
        </tr>
        </table>
    `;

    box.style.display = "block";

}


// AGAR BISA DIPANGGIL DARI HTML
window.simpanKulakan = simpanKulakan;
window.editBelanja = editBelanja;
window.lunasBelanja = lunasBelanja;
window.hapusBelanja = hapusBelanja;
window.cariBelanja = cariBelanja;
window.tambahBarisItem = tambahBarisItem;
window.hapusBarisItem = hapusBarisItem;
window.isiNamaOtomatisBaris = isiNamaOtomatisBaris;
window.toggleJumlahDibayar = toggleJumlahDibayar;
window.toggleRekap = toggleRekap;
window.tampilPetunjukKategori = tampilPetunjukKategori;
window.pilihJenisPreset = pilihJenisPreset;


// MULAI MEMBACA FIREBASE, LALU COBA KIRIM SISA DATA YANG BELUM TERSINKRON
ambilBelanjaFirebase().then(sinkronKeFirebase);
