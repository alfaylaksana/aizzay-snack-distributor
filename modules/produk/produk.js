import { db } from "../firebase.js";

import {
collection,
getDocs,
doc,
setDoc,
deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

// DATA PRODUK
let produk = JSON.parse(localStorage.getItem("produkAizzay")) || [];
let antrianHapus = JSON.parse(localStorage.getItem("produkHapusAizzay")) || [];

// KODE ASLI PRODUK YANG SEDANG DIEDIT (kode = ID dokumen di Firebase, jadi kalau kode berubah dokumen lama harus dihapus)
let kodeAsliEdit = null;

// TAMPIL DULUAN DARI LOCAL STORAGE (offline-first, langsung kelihatan tanpa nunggu internet)
tampilProduk();


// SIMPAN LOCAL STORAGE
function simpanStorage(){
    localStorage.setItem(
        "produkAizzay",
        JSON.stringify(produk)
    );
}
function simpanAntrianHapus(){
    localStorage.setItem(
        "produkHapusAizzay",
        JSON.stringify(antrianHapus)
    );
}


// AMBIL DATA FIREBASE (sinkron di belakang layar, tidak menghalangi tampilan offline)
async function ambilProdukFirebase(){

    try {

        const snapshot = await getDocs(
            collection(db,"produk")
        );

        snapshot.forEach((doc)=>{

            const dataFirebase = doc.data();

            if(antrianHapus.includes(dataFirebase.kode)){
                return;
            }

            const indexLokal = produk.findIndex(
                p => p.kode === dataFirebase.kode
            );

            if(indexLokal >= 0){
                if(produk[indexLokal].sinkron !== false){
                    // Data lokal sudah tersinkron sebelumnya -> aman ditimpa versi Firebase
                    produk[indexLokal] = {...dataFirebase, sinkron:true};
                }
                // Kalau sinkron:false -> ada perubahan lokal yang belum terkirim, jangan ditimpa dulu
            } else {
                produk.push({...dataFirebase, sinkron:true});
            }

        });

        simpanStorage();
        tampilProduk();

    } catch (err) {

        // Kemungkinan besar offline / tidak ada koneksi -> tetap pakai data lokal, tidak apa-apa
        console.log("Gagal sinkron Firebase (mungkin offline):", err.message);

    }

}

// KIRIM DATA LOKAL YANG BELUM TERSINKRON KE FIREBASE
async function sinkronKeFirebase(){

    let adaPerubahan = false;

    for(const p of produk){

        if(p.sinkron === false){

            try {

                await setDoc(doc(db,"produk",p.kode), p);

                p.sinkron = true;
                adaPerubahan = true;

            } catch (err) {

                // Masih offline / gagal kirim -> biarkan sinkron:false, dicoba lagi nanti
                console.log("Gagal sinkron produk " + p.kode + ":", err.message);

            }

        }

    }

    if(adaPerubahan){
        simpanStorage();
    }

}

// COBA SINKRON OTOMATIS SETIAP KALI KONEKSI INTERNET KEMBALI
window.addEventListener("online", sinkronKeFirebase);


function tampilProduk(data = produk){

    let area = document.getElementById(
        "daftarProduk"
    );


    if(!area){
        console.log(
            "daftarProduk tidak ditemukan"
        );
        return;
    }


    area.innerHTML = "";


    data.forEach((p,index)=>{


        area.innerHTML += `

        <div class="card">

            <h3>${p.kode || ""}</h3>

            <b>${p.nama || ""}</b>

            <p>
            Berat Bal : ${p.berat || 0} kg
            </p>


            <p>
            Harga Toko :
            Rp ${Number(p.hargaToko || 0)
            .toLocaleString()}
            </p>


            <p>
            Harga Jual :
            Rp ${Number(p.hargaJual || 0)
            .toLocaleString()}
            </p>


            <p>
            Rasio Packing :
            ${p.rasioPacking ? p.rasioPacking + " bks / bal" : "-"}
            </p>


            <p>
            Status :
            <span class="${p.status === 'nonaktif' ? 'status-nonaktif' : 'status-aktif'}">
            ${p.status || "aktif"}
            </span>
            </p>

            <span class="sinkron-badge">
            ${p.sinkron === false ? "🟡" : "🟢"}
            </span>


            <button class="btn-icon" onclick="editProduk(${index})">
            ✏️
            </button>


            <button class="btn-icon" onclick="nonaktifProduk(${index})">
            ⛔
            </button>

            <button class="btn-icon" onclick="hapusProduk(${index})">
            🗑️
            </button>


        </div>

        `;

    });

}
// CARI PRODUK
function cariProduk(){

    let kata = document
        .getElementById("cariProduk")
        .value
        .toLowerCase();

    let hasil = produk.filter(p =>
        (p.nama || "")
        .toLowerCase()
        .includes(kata)
    );

    tampilProduk(hasil);

}



// SIMPAN PRODUK
function simpanProduk(){

    let data = {

        kode: document
            .getElementById("kode")
            .value
            .trim()
            .toUpperCase(),

        nama: document
            .getElementById("nama")
            .value,

        kategori: document
            .getElementById("kategori")
            .value,

        berat: Number(
            document
            .getElementById("berat")
            .value
        ),

        modal: Number(
            document
            .getElementById("modal")
            .value
        ),

        hargaToko: Number(
            document
            .getElementById("hargaToko")
            .value
        ),

        hargaJual: Number(
            document
            .getElementById("hargaJual")
            .value
        ),

        rasioPacking: Number(
            document
            .getElementById("rasioPacking")
            .value
        ),

        catatan: document
            .getElementById("catatan")
            .value,

        status: "aktif",

        sinkron: false

    };


    if(!data.kode || !data.nama){

        alert("Kode dan Nama wajib diisi");
        return;

    }


    let cek = produk.some(
        p => p.kode === data.kode
    );

    if(cek){

        alert("Kode produk sudah ada");
        return;

    }


    // KALAU KODE BERUBAH SAAT EDIT (misal spasi dibuang), DOKUMEN LAMA DI FIREBASE IKUT DIHAPUS
    // supaya tidak muncul lagi sebagai produk dobel setelah sinkron
    let kodeLamaDihapus = false;

    if(kodeAsliEdit !== null && kodeAsliEdit !== data.kode){
        antrianHapus.push(kodeAsliEdit);
        simpanAntrianHapus();
        kodeLamaDihapus = true;
    }

    kodeAsliEdit = null;

    produk.push(data);

    simpanStorage();

    tampilProduk();

    alert("Produk berhasil ditambahkan");

    sinkronKeFirebase();

    if(kodeLamaDihapus){
        prosesAntrianHapus();
    }

}



// EDIT PRODUK
function editProduk(index){

    let p = produk[index];

    kodeAsliEdit = p.kode;

    document.getElementById("kode").value = p.kode;
    document.getElementById("nama").value = p.nama;
    document.getElementById("kategori").value = p.kategori || "";
    document.getElementById("berat").value = p.berat;
    document.getElementById("modal").value = p.modal || "";
    document.getElementById("hargaToko").value = p.hargaToko;
    document.getElementById("hargaJual").value = p.hargaJual;
    document.getElementById("rasioPacking").value = p.rasioPacking || "";
    document.getElementById("catatan").value = p.catatan || "";

    produk.splice(index,1);

    simpanStorage();

    alert("Silakan ubah data lalu tekan Simpan");

}



// HAPUS PRODUK PERMANEN (BUKAN SEKADAR NONAKTIF)
function hapusProduk(index){

    let p = produk[index];

    if(!confirm(
        "Yakin HAPUS PERMANEN produk " + p.kode + " - " + p.nama + "?\n\n" +
        "Ini beda dari Nonaktifkan — data ini akan hilang sama sekali, termasuk dari Firebase.\n\n" +
        "Kalau produk ini pernah dipakai di riwayat Belanja/Packing/Toko, riwayat itu TIDAK ikut terhapus, tapi jadi tidak bisa dicocokkan lagi ke produk ini."
    )){
        return;
    }

    produk.splice(index, 1);
    simpanStorage();
    tampilProduk();

    antrianHapus.push(p.kode);
    simpanAntrianHapus();

    prosesAntrianHapus();

}


// PROSES ANTRIAN HAPUS PERMANEN KE FIREBASE
async function prosesAntrianHapus(){

    let sisaAntrian = [];

    for(const kode of antrianHapus){
        try {
            await deleteDoc(doc(db, "produk", kode));
        } catch (err) {
            console.log("Gagal hapus produk " + kode + " di Firebase (mungkin offline):", err.message);
            sisaAntrian.push(kode);
        }
    }

    antrianHapus = sisaAntrian;
    simpanAntrianHapus();

}

window.addEventListener("online", prosesAntrianHapus);


// NONAKTIF PRODUK
function nonaktifProduk(index){

    produk[index].status = "nonaktif";
    produk[index].sinkron = false;

    simpanStorage();

    tampilProduk();

    alert("Produk berhasil dinonaktifkan");

    sinkronKeFirebase();

}



// AGAR BISA DIPANGGIL DARI HTML
window.simpanProduk = simpanProduk;
window.editProduk = editProduk;
window.nonaktifProduk = nonaktifProduk;
window.hapusProduk = hapusProduk;
window.cariProduk = cariProduk;



// PROSES ANTRIAN HAPUS DULU, BARU AMBIL DATA FIREBASE (HINDARI RACE CONDITION), BARU SINKRON SISA DATA
prosesAntrianHapus()
    .then(ambilProdukFirebase)
    .then(sinkronKeFirebase);
