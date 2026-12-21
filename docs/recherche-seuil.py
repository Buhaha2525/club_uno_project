# Évaluation du seuil de recherche (US-12) : python3 docs/recherche-seuil.py (PostgreSQL local, base secondtech, extensions pg_trgm et unaccent + immutable_unaccent).
import subprocess, json
titres = ["HP EliteBook 840 G6 i5 16 Go SSD 512","iPhone 12 128 Go bleu","iPhone 11 64 Go noir","iPad 9e génération 64 Go",
"Imprimante Epson EcoTank L3250","Imprimante HP LaserJet Pro M404","Écran Dell 24 pouces P2419H","MacBook Air M1 8 Go",
"MacBook Pro M2 14 pouces","Samsung Galaxy A54 5G","Samsung Galaxy S10 écran fissuré","Clavier + souris Logitech MK270",
"Lenovo ThinkPad T480 i7","Routeur TP-Link Archer C6","Disque SSD Samsung 1 To","PC de bureau Dell OptiPlex 7070",
"Sacoche ordinateur 15,6 pouces","Carte mère ASUS pour pièces","Microsoft Office 2021 licence","Tecno Camon 20 Pro",
"Tecno Spark 10 Pro","Switch Cisco 24 ports","Asus VivoBook 15 Ryzen 5","Onduleur APC 1500 VA","Xiaomi Redmi Note 12",
"Webcam Logitech C920","Acer Aspire 5 i3","Barrette RAM 16 Go DDR4","Scanner Canon LiDE 300","Google Pixel 6a",
"Nokia 105 neuf","Chargeur HP 65W original","Souris sans fil Logitech M185","Tablette Samsung Galaxy Tab A8",
"Imprimante Canon Pixma G3410","Disque dur externe Seagate 2 To","Clé USB SanDisk 64 Go","Casque JBL Tune 510BT",
"Écouteurs Apple AirPods 2","Toshiba Satellite pour pièces"]
# requête → indices attendus (titres pertinents)
def idx(*subs): return sorted(i for i,t in enumerate(titres) if any(s in t.lower() for s in subs))
cas = {
 "iphon": idx("iphone"), "Iphone": idx("iphone"), "IPHONE 12": [1], "iphone 12": [1], "aiphone": idx("iphone"),
 "elitbook": [0], "elitebok": [0], "elite book": [0], "thinkpd": [12], "lenvo": [12], "macbok": idx("macbook"), "mackbook": idx("macbook"),
 "samsun": idx("samsung"), "samsumg galaxy": idx("galaxy"), "imprimente": idx("imprimante"), "imprimante epson": [4], "epson imprimante": [4],
 "techno camon": [19], "techno": idx("tecno"), "tecno": idx("tecno"), "logitec": idx("logitech"), "sourie": idx("souris"), "souris": idx("souris"),
 "ecran": [6,10], "écran dell": [6], "chargeur": [31], "routeur": [13], "rooter": [13], "onduleur": [23], "ondulateur": [23],
 "airpod": [38], "seagate": [35], "sandisk": [36], "jbl": [37], "pixel": [29], "redmi": [24], "xiaomi": [24], "xiomi": [24],
 "canon": [28,34], "cannon": [28,34], "barette ram": [27], "vivobook": [22], "ryzen": [22],
 # ne doit rien trouver (ou pas ceux-là)
 "macbook m3 ziguinchor": [], "playstation": [], "frigo": [], "voiture": [], "ipad pro": [], "galaxy s23": [], "asus rog": [],
 "telephone": [], "telefone": [], "phone": idx("phone"), "tablette": [33], "tablete": [33], "ordi": [16], "hp": idx("hp "," hp"), "dell": idx("dell"), "ssd": idx("ssd"), "16 go": idx("16 go"),
}
def run(seuil, FN):
    vals=",".join("(%d,$t$%s$t$)"%(i,t) for i,t in enumerate(titres))
    out={}
    for q,exp in cas.items():
        words=[w for w in q.lower().split() if w][:6]
        conds=[]
        for w in words:
            lit=w.replace("'","''")
            c=f"immutable_unaccent(lower(t)) LIKE '%%'||immutable_unaccent('{lit}')||'%%'"
            if len(w)>=4: c=f"({c} OR {FN}(immutable_unaccent('{lit}'), immutable_unaccent(lower(t))) > {seuil})"
            conds.append(c)
        sql=f"SELECT i FROM (VALUES {vals}) v(i,t) WHERE {' AND '.join(conds)} ORDER BY i"
        r=subprocess.run(["psql","-h","localhost","-U","secondtech","-d","secondtech","-At","-c",sql],capture_output=True,text=True,env={"PGPASSWORD":"secondtech","PATH":"/usr/bin:/bin"})
        got=[int(x) for x in r.stdout.split()]
        out[q]=(exp,got)
    return out
import sys
for FN in ['word_similarity','strict_word_similarity']:
  print(FN)
  for seuil in [0.3,0.35,0.4,0.45,0.5,0.55]:
    res=run(seuil, FN)
    tp=sum(len(set(e)&set(g)) for e,g in res.values()); fp=sum(len(set(g)-set(e)) for e,g in res.values()); fn=sum(len(set(e)-set(g)) for e,g in res.values())
    bad=[q for q,(e,g) in res.items() if e!=g]
    print(f"seuil {seuil:.2f} : trouvés {tp}/{tp+fn} · hors sujet {fp} · requêtes imparfaites {len(bad)} : {', '.join(bad)}")

