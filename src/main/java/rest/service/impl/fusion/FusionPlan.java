package rest.service.impl.fusion;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;

/**
 * Calcul pur d'une fusion de produits (notice NOTICE_FUSION_PRODUITS.md) : a partir de l'etat des deux fiches, ce qui
 * doit bouger. Aucune base ici, pour que les regles soient verifiees sur des milliers de cas (FusionPlanCoherenceTest).
 */
public final class FusionPlan {

    /** Lot d'une fiche. */
    public static final class Lot {
        public final String id;
        public final String numero;
        public final int stock;
        /** Peremption (jour, aaaa-mm-jj) : deux lots de meme numero ne sont additionnes que s'ils ont la meme. */
        public final String peremption;

        public Lot(String id, String numero, int stock) {
            this(id, numero, stock, null);
        }

        public Lot(String id, String numero, int stock, String peremption) {
            this.id = id;
            this.numero = numero;
            this.stock = stock;
            this.peremption = peremption;
        }

        /** Cle de rapprochement : numero nettoye et peremption ; null si le lot n'a pas de numero. */
        String cle() {
            String n = nettoyer(numero);
            return n == null ? null : n + "|" + (peremption == null ? "" : peremption);
        }
    }

    /** Code d'une fiche chez un grossiste (ligne t_famille_grossiste active). */
    public static final class Code {
        public final String id;
        public final String grossisteId;
        public final String code;

        public Code(String id, String grossisteId, String code) {
            this.id = id;
            this.grossisteId = grossisteId;
            this.code = code;
        }
    }

    /** Etat d'une fiche avant la fusion. */
    public static final class Fiche {
        public final Map<String, Integer> stocks = new TreeMap<>();
        public int reserve;
        public final List<Lot> lots = new ArrayList<>();
        public final List<Code> codes = new ArrayList<>();
        public String cip;
        public String cip2;
        public String ean;
    }

    /** Transfert de stock d'un emplacement : sortie sur la source, entree sur la cible, meme quantite. */
    public static final class Transfert {
        public final String emplacement;
        public final int quantite;
        public final int sourceAvant;
        public final int cibleAvant;

        Transfert(String emplacement, int quantite, int sourceAvant, int cibleAvant) {
            this.emplacement = emplacement;
            this.quantite = quantite;
            this.sourceAvant = sourceAvant;
            this.cibleAvant = cibleAvant;
        }

        public int sourceApres() {
            return sourceAvant - quantite;
        }

        public int cibleApres() {
            return cibleAvant + quantite;
        }
    }

    /** Lot de la source : rattache (lotCibleId null) ou additionne au lot de meme numero de la cible. */
    public static final class LotAction {
        public final Lot lot;
        public final String lotCibleId;
        public final int stockLotCibleAvant;

        LotAction(Lot lot, String lotCibleId, int stockLotCibleAvant) {
            this.lot = lot;
            this.lotCibleId = lotCibleId;
            this.stockLotCibleAvant = stockLotCibleAvant;
        }

        public boolean additionne() {
            return lotCibleId != null;
        }
    }

    /**
     * Code grossiste de la source : deplace (autre grossiste) ou remplace par la ligne de la cible (meme grossiste ; la
     * ligne de la source est desactivee, le code de la cible garde, repris de la source s'il etait vide).
     */
    public static final class CodeAction {
        public final Code code;
        public final String codeNettoye;
        public final Code ligneCible;
        public final String codeCibleApres;

        CodeAction(Code code, String codeNettoye, Code ligneCible, String codeCibleApres) {
            this.code = code;
            this.codeNettoye = codeNettoye;
            this.ligneCible = ligneCible;
            this.codeCibleApres = codeCibleApres;
        }

        public boolean deplace() {
            return ligneCible == null;
        }
    }

    public final List<Transfert> transferts;
    public final int reserveTransferee;
    public final List<LotAction> lots;
    public final List<CodeAction> codes;
    /** CIP de la source sans espaces. */
    public final String cipSourceNettoye;
    /** Code secondaire de la cible apres fusion (null : inchange). */
    public final String cip2CibleApres;
    /** EAN de la cible apres fusion (null : inchange). */
    public final String eanCibleApres;

    private FusionPlan(List<Transfert> transferts, int reserve, List<LotAction> lots, List<CodeAction> codes,
            String cipSource, String cip2, String ean) {
        this.transferts = Collections.unmodifiableList(transferts);
        this.reserveTransferee = reserve;
        this.lots = Collections.unmodifiableList(lots);
        this.codes = Collections.unmodifiableList(codes);
        this.cipSourceNettoye = cipSource;
        this.cip2CibleApres = cip2;
        this.eanCibleApres = ean;
    }

    /** Retire tous les blancs (espaces, insecables, tabulations) d'un code. */
    public static String nettoyer(String code) {
        if (code == null) {
            return null;
        }
        String s = code.replaceAll("[\\s\\u00A0]+", "");
        return s.isEmpty() ? null : s;
    }

    /**
     * Calcule la fusion. Les stocks negatifs sont refuses avant (refus prealable) : ici ils levent une erreur.
     */
    public static FusionPlan calculer(Fiche source, Fiche cible) {
        List<Transfert> transferts = new ArrayList<>();
        for (Map.Entry<String, Integer> e : source.stocks.entrySet()) {
            int q = e.getValue() == null ? 0 : e.getValue();
            if (q < 0) {
                throw new IllegalArgumentException("stock negatif sur la source");
            }
            if (q == 0) {
                continue;
            }
            int c = cible.stocks.getOrDefault(e.getKey(), 0);
            transferts.add(new Transfert(e.getKey(), q, q, c));
        }
        if (source.reserve < 0) {
            throw new IllegalArgumentException("reserve negative sur la source");
        }

        Map<String, Lot> lotsCibleParNumero = new LinkedHashMap<>();
        for (Lot l : cible.lots) {
            String n = l.cle();
            if (n != null) {
                lotsCibleParNumero.putIfAbsent(n, l);
            }
        }
        List<LotAction> lots = new ArrayList<>();
        Map<String, Integer> ajouts = new LinkedHashMap<>();
        for (Lot l : source.lots) {
            String n = l.cle();
            Lot lc = n == null ? null : lotsCibleParNumero.get(n);
            if (lc == null) {
                lots.add(new LotAction(l, null, 0));
            } else {
                int deja = ajouts.getOrDefault(lc.id, 0);
                lots.add(new LotAction(l, lc.id, lc.stock + deja));
                ajouts.put(lc.id, deja + Math.max(0, l.stock));
            }
        }

        Map<String, Code> codesCible = new LinkedHashMap<>();
        for (Code c : cible.codes) {
            // doublon deja present sur la cible chez un grossiste : la ligne qui porte un code prime sur une ligne vide
            Code deja = codesCible.get(c.grossisteId);
            if (deja == null || (nettoyer(deja.code) == null && nettoyer(c.code) != null)) {
                codesCible.put(c.grossisteId, c);
            }
        }
        List<CodeAction> codes = new ArrayList<>();
        Map<String, String> codeCibleCourant = new LinkedHashMap<>();
        for (Code c : source.codes) {
            String net = nettoyer(c.code);
            Code lc = codesCible.get(c.grossisteId);
            if (lc == null) {
                codes.add(new CodeAction(c, net, null, null));
                // une seconde ligne de la source chez ce grossiste remplace celle qu'on vient de deplacer
                codesCible.put(c.grossisteId, new Code(c.id, c.grossisteId, net));
                codeCibleCourant.put(c.grossisteId, net);
            } else {
                String actuel = codeCibleCourant.containsKey(c.grossisteId) ? codeCibleCourant.get(c.grossisteId)
                        : nettoyer(lc.code);
                String apres = actuel != null ? actuel : net;
                codes.add(new CodeAction(c, net, lc, apres));
                codeCibleCourant.put(c.grossisteId, apres);
            }
        }

        String cipSource = nettoyer(source.cip);
        String cipCible = nettoyer(cible.cip);
        String cip2 = null;
        if (cipSource != null && !cipSource.equals(cipCible) && nettoyer(cible.cip2) == null) {
            cip2 = cipSource;
        }
        String ean = null;
        if (nettoyer(cible.ean) == null && nettoyer(source.ean) != null) {
            ean = nettoyer(source.ean);
        }
        return new FusionPlan(transferts, source.reserve, lots, codes, cipSource, cip2, ean);
    }

    /** Stock de la cible apres fusion, par emplacement. */
    public Map<String, Integer> stocksCibleApres(Fiche cible) {
        Map<String, Integer> r = new TreeMap<>(cible.stocks);
        for (Transfert t : transferts) {
            r.merge(t.emplacement, t.quantite, Integer::sum);
        }
        return r;
    }

    /** Stock de la source apres fusion, par emplacement (toujours 0 la ou il y avait du stock). */
    public Map<String, Integer> stocksSourceApres(Fiche source) {
        Map<String, Integer> r = new TreeMap<>(source.stocks);
        for (Transfert t : transferts) {
            r.put(t.emplacement, t.sourceApres());
        }
        return r;
    }

    public int quantiteTotale() {
        return transferts.stream().mapToInt(t -> t.quantite).sum();
    }

    @Override
    public String toString() {
        return "FusionPlan{transferts=" + transferts.size() + ", reserve=" + reserveTransferee + ", lots=" + lots.size()
                + ", codes=" + codes.size() + ", cip2=" + Objects.toString(cip2CibleApres) + "}";
    }
}
