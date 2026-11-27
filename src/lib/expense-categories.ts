export const expenseGroups = {
 'Faturalar':['Elektrik faturası','Su faturası','Doğalgaz faturası','Telefon faturası','İnternet faturası','Diğer faturalar'],
 'Büro giderleri':['Kırtasiye','Temizlik malzemeleri','Büro ekipmanları','Bakım ve onarım','Büro sarf malzemeleri','Diğer büro giderleri'],
 'Mutfak giderleri':['Çay','Kahve','Şeker','Yemek','Market alışverişi','İçme suyu','İçecekler','Mutfak malzemeleri','Diğer mutfak giderleri'],
 'Personel giderleri':['Maaş','Personel avansı','SGK primleri','Fazla mesai','Prim ve ikramiye','Yol ve ulaşım','Harcırah','Diğer personel giderleri','Prim','İkramiye','Yemek'],
 'Kira ve aidat':['İşyeri kirası','Depo kirası','Aidat','Diğer kira giderleri'],
 'Araç ve ulaşım':['Yakıt','Araç bakım ve onarımı','Araç sigortası','Ulaşım','Otopark','Diğer araç giderleri','Muayene','Nakliye'],
 'Yazılım ve abonelikler':['Yazılım lisansları','Hosting','Alan adı','Bulut hizmetleri','Dijital abonelikler','Diğer abonelikler'],
 'Diğer giderler':['Özelleştirilebilir kategori']
} as const;
// Stable default keys, independent from user-editable labels and order.
export const legacyExpenseKeys = {RENT:"child:4:0",ELECTRICITY:"child:0:0",STAFF:"root:3",TRANSPORT:"root:5",MAINTENANCE:"child:1:3",CONSUMABLES:"child:1:4",INSTALLATION:"legacy:INSTALLATION",OTHER:"root:7"} as const;
export const financeMenu=['Finansal Genel Bakış','Günlük Finans Takibi','Alacaklar','Borçlar','Tahsilatlar','Tedarikçi ödemeleri','Kurum İçi Giderler','Diğer ödemeler','Kasa ve Banka','Cari Hesap Ekstreleri','Ödeme ve Vade Takvimi','Çek ve Senetler','Nakit Akışı'];
