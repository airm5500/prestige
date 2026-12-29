package rest.service.ticket;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import rest.service.ticket.ConversionTicket.Article;
import rest.service.ticket.ConversionTicket.Section;

/**
 * Cas 1 du 03/11/2026 : ticket client combine (modele {@link ModeleTicket#VENTE_MIXTE}) : la vente assurance et la
 * vente comptant nees de la meme saisie sur un seul papier, un seul code-barres (celui de la vente assurance).
 *
 * <p>
 * Construction pure, a partir de valeurs deja calculees par la cloture : rien n'est recalcule ici. Rend a la fois les
 * lignes de l'ancien ticket (datas, sous-totaux, bloc client) et les sections du nouveau modele.
 */
public final class TicketCombine {

    public static final String TITRE_ASSURANCE = "VENTE ASSURANCE";
    public static final String TITRE_COMPTANT = "VENTE AU COMPTANT";
    public static final String TTC_DEUX_VENTES = "Total des deux ventes";
    public static final String CREDIT = "Crédit";
    public static final String COMPTANT = "Comptant";

    /**
     * Retour du 26/11 : « Crédit » et « Comptant », totaux des deux ventes, imprimes entre etoiles (« *Crédit* ») et en
     * gras ; les autres libelles tels quels.
     */
    public static String libelleImprime(String libelle) {
        return CREDIT.equals(libelle) || COMPTANT.equals(libelle) ? "*" + libelle + "*" : libelle;
    }

    /**
     * Retour du 03/12 : montants du ticket combine = montants de l'ecran et de la caisse. Le net est la part client de
     * toute la vente (assurance + comptant) arrondie comme le net de la caisse ; le comptant est arrondi au multiple de
     * 5 superieur ({@link rest.service.vente.LigneComptant#arrondi5}) ; la part du client est le reste (net -
     * comptant). Avant, chaque montant etait arrondi a part au plus proche : comptant 4147 imprime 4145 quand l'ecran
     * encaissait 4150, net du ticket 6880 au lieu de 6885.
     *
     * @return { part du client, comptant }
     */
    public static int[] montantsArrondis(int partClientVoExacte, int comptantExact) {
        int partVo = Math.max(0, partClientVoExacte);
        int comptant = Math.max(0, comptantExact);
        int netComptant = rest.service.vente.LigneComptant.arrondi5(comptant);
        int net = partVo + comptant <= 0 ? 0 : util.NumberUtils.arrondiModuloOfNumber(partVo + comptant, 5);
        return new int[] { Math.max(0, net - netComptant), netComptant };
    }

    /**
     * Defaut du 29/12 (rapprochement ligne comptant sur clementine) : part du client a imprimer pour une vente
     * assurance ou carnet, sur tous ses tickets. Vente liee a une vente comptant : celle de l'ecran, de la caisse et du
     * ticket combine ({@link #montantsArrondis}) ; le ticket assurance l'arrondissait seule (4928 imprime 4930 quand la
     * caisse encaissait 4925 + 2695 = 7620). Sans vente liee : la part arrondie au plus proche, comme avant. Une
     * contre-ecriture d'annulation (part negative) suit la vente qu'elle annule.
     *
     * @param partExacte
     *            part du client enregistree (int_CUST_PART), negative sur une contre-ecriture
     * @param comptantLie
     *            vente comptant liee, ou null
     */
    public static int partClientImprimee(int partExacte, dal.TPreenregistrement comptantLie) {
        int part = Math.abs(partExacte);
        int arrondie = comptantLie == null ? util.NumberUtils.arrondiModuloOfNumber(part, 5) : montantsArrondis(part,
                valeur(comptantLie.getIntPRICE()) - valeur(comptantLie.getIntPRICEREMISE()))[0];
        return partExacte < 0 ? -arrondie : arrondie;
    }

    /** {@link #partClientImprimee(int, dal.TPreenregistrement)}, la vente comptant liee etant lue en base. */
    public static int partClientImprimee(javax.persistence.EntityManager em, dal.TPreenregistrement vente) {
        int part = vente.getIntCUSTPART() == null ? 0 : vente.getIntCUSTPART();
        dal.TPreenregistrement origine = vente;
        if (part < 0 && vente.getLgPARENTID() != null) {
            origine = em.find(dal.TPreenregistrement.class, vente.getLgPARENTID());
        }
        if (origine == null || origine.getLgVENTELIEEID() == null || origine.getLgVENTELIEEID().trim().isEmpty()) {
            return partClientImprimee(part, null);
        }
        dal.TPreenregistrement liee = em.find(dal.TPreenregistrement.class, origine.getLgVENTELIEEID());
        boolean reciproque = liee != null && origine.getLgPREENREGISTREMENTID().equals(liee.getLgVENTELIEEID());
        return partClientImprimee(part, reciproque ? liee : null);
    }

    private static int valeur(Integer v) {
        return v == null ? 0 : v;
    }

    public static boolean libelleEnGras(String libelle) {
        return CREDIT.equals(libelle) || COMPTANT.equals(libelle);
    }

    /** Ce que la cloture a enregistre pour les deux ventes. */
    public static final class Entree {
        public String refVo = "";
        public String refVno = "";
        public List<Article> articlesVo = Collections.emptyList();
        public List<Article> articlesVno = Collections.emptyList();
        /** Nom, taux (entier) et part de chaque tiers-payant de la vente assurance. */
        public List<String[]> tiersPayants = Collections.emptyList();
        public int totalVo;
        public int remiseVo;
        public int partClientVo;
        public int totalVno;
        public int remiseVno;
        public int netVno;
        public String assure = "";
        /** Mode de reglement (un seul) ou lignes « nom, montant » (plusieurs). */
        public String modeReglement = "";
        public List<String[]> reglements = Collections.emptyList();
        public int verse;
        public int monnaie;
        /**
         * Ticket monnaie cree sur la part du client (lot 3b) : son numero, la monnaie remise et le restant du, lus dans
         * le ticket ; null : la ligne « Monnaie » d'aujourd'hui.
         */
        public String ticketMonnaie;
        public int monnaieRemise;
        public int monnaieRestantDue;
        /** Plan du 06/11 point 6 : vente differee, et acompte encaisse en especes (0 : rien). */
        public boolean differe;
        public int especesDiffere;
    }

    /** Ce que l'imprimeur recoit. */
    public static final class Sortie {
        public String titre = "";
        public final List<String> datas = new ArrayList<>();
        public final List<String> subtotal = new ArrayList<>();
        public final List<String> infoTiersPayants = new ArrayList<>();
        public final List<Section> sections = new ArrayList<>();
        public final List<Article> articles = new ArrayList<>();
        public int net;
        public int ttc;
    }

    private TicketCombine() {
    }

    /**
     * Demande 66 (20/11) : taux tels qu'imprimes pour des organismes « nom, taux, part », regle
     * {@link CreditLigne#tauxAffiches} ; un taux illisible est imprime tel quel. Les tableaux recus ne sont pas
     * modifies.
     */
    static List<String> tauxImprimes(List<String[]> tiersPayants) {
        List<Integer> bruts = new ArrayList<>();
        boolean lisibles = true;
        for (String[] tp : tiersPayants) {
            try {
                bruts.add(Integer.valueOf(tp[1].trim()));
            } catch (RuntimeException x) {
                lisibles = false;
                break;
            }
        }
        List<String> res = new ArrayList<>();
        if (!lisibles) {
            for (String[] tp : tiersPayants) {
                res.add(tp[1]);
            }
            return res;
        }
        for (Integer t : CreditLigne.tauxAffiches(bruts)) {
            res.add(String.valueOf(t));
        }
        return res;
    }

    public static Sortie construire(Entree e) {
        Sortie s = new Sortie();
        s.titre = "Ticket N° " + e.refVo + " | " + e.refVno;
        s.net = Math.max(0, e.partClientVo) + Math.max(0, e.netVno);
        s.ttc = e.totalVo + e.totalVno;

        /* section assurance */
        List<String[]> totauxVo = new ArrayList<>();
        // retour du 26/11 : « Crédit » = total des produits de la vente assurance, entre les produits et les
        // organismes,
        // comme « Comptant » termine la section comptant
        totauxVo.add(new String[] { CREDIT, ConversionTicket.nombre(e.totalVo) });
        // demande 66 (20/11) : taux imprimes bornes a 100 % au total, dans l'ordre recu (celui du bloc client du ticket
        // de vente, organismes a part nulle deja retires) ; les parts ne changent pas
        List<String> taux = tauxImprimes(e.tiersPayants);
        for (int i = 0; i < e.tiersPayants.size(); i++) {
            String[] tp = e.tiersPayants.get(i);
            totauxVo.add(new String[] { tp[0] + " " + taux.get(i) + " %", ConversionTicket.nombre(entier(tp[2])) });
        }
        if (e.remiseVo > 0) {
            totauxVo.add(new String[] { "(-) Remise", ConversionTicket.nombre(e.remiseVo) });
        }
        totauxVo.add(new String[] { "Part du client", ConversionTicket.nombre(e.partClientVo) });
        s.sections.add(new Section(TITRE_ASSURANCE + " — " + e.refVo, e.articlesVo, totauxVo));

        /* section comptant : retour du 03/11, plus de mention « LIGNE COMPTANT » sous les articles (le titre suffit) */
        List<Article> comptant = new ArrayList<>(e.articlesVno);
        List<String[]> totauxVno = new ArrayList<>();
        if (e.remiseVno > 0) {
            totauxVno.add(new String[] { "(-) Remise", ConversionTicket.nombre(e.remiseVno) });
        }
        totauxVno.add(new String[] { COMPTANT, ConversionTicket.nombre(e.netVno) });
        s.sections.add(new Section(TITRE_COMPTANT + " — " + e.refVno, comptant, totauxVno));

        s.articles.addAll(e.articlesVo);
        s.articles.addAll(comptant);

        /* ancien ticket : memes informations en lignes « qte; *;designation;pu;montant » */
        s.datas.add(" ; ;" + TITRE_ASSURANCE + " " + e.refVo + ";;");
        for (Article a : e.articlesVo) {
            ligneArticle(s.datas, a);
        }
        for (String[] t : totauxVo) {
            s.datas.add(" ; ;" + libelleImprime(t[0]) + ";;" + t[1]);
        }
        s.datas.add(" ; ;" + TITRE_COMPTANT + " " + e.refVno + ";;");
        for (Article a : comptant) {
            ligneArticle(s.datas, a);
        }
        for (String[] t : totauxVno) {
            s.datas.add(" ; ;" + libelleImprime(t[0]) + ";;" + t[1]);
        }
        s.datas.add(";;;;------");
        s.datas.add(";;;;" + ConversionTicket.nombre(s.ttc));

        if (!vide(e.assure)) {
            s.infoTiersPayants.add("Assuré / bénéficiaire:: " + e.assure.trim());
        }

        s.subtotal.add("Net à payer: ;     " + ConversionTicket.nombre(s.net) + "; F CFA;1");
        if (e.reglements != null && e.reglements.size() > 1) {
            for (String[] r : e.reglements) {
                s.subtotal.add(r[0] + ": ;     " + ConversionTicket.nombre(entier(r[1])) + "; ;0");
            }
        } else {
            s.subtotal.add("Règlement: ;     " + (vide(e.modeReglement) ? "-" : e.modeReglement.trim()) + "; ;0");
        }
        s.subtotal.add("Montant Versé: ;     " + ConversionTicket.nombre(e.verse) + "; F CFA;0");
        if (e.ticketMonnaie != null) {
            s.subtotal.add(
                    "Monnaie remise: ;     " + ConversionTicket.nombre(Math.max(0, e.monnaieRemise)) + "; F CFA;1");
            s.subtotal.add("Monnaie restant due: ;     " + ConversionTicket.nombre(Math.max(0, e.monnaieRestantDue))
                    + "; F CFA;1");
            s.subtotal.add("Ticket monnaie n°: ;     " + e.ticketMonnaie + "; ;0");
        } else {
            s.subtotal.add("Monnaie: ;     " + ConversionTicket.nombre(Math.max(0, e.monnaie)) + "; F CFA;0");
        }
        if (e.differe) {
            List<String> r = ReglementTicket.differe(s.subtotal, e.especesDiffere);
            s.subtotal.clear();
            s.subtotal.addAll(r);
        }
        return s;
    }

    private static void ligneArticle(List<String> datas, Article a) {
        datas.add(" " + a.quantite + "; *;" + coupe(a.designation, 20) + ";" + ConversionTicket.nombre(a.prixUnitaire)
                + ";" + ConversionTicket.nombre(a.montant));
        for (String c : a.credits) {
            datas.add(" ; ;" + c + ";;");
        }
    }

    private static String coupe(String s, int n) {
        if (s == null) {
            return "";
        }
        return s.length() <= n ? s : s.substring(0, n);
    }

    private static int entier(String v) {
        try {
            return Integer.parseInt(v.replaceAll("[^0-9-]", ""));
        } catch (RuntimeException e) {
            return 0;
        }
    }

    private static boolean vide(String v) {
        return v == null || v.trim().isEmpty();
    }
}
