package rest.service.impl.abc;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Calendar;
import java.util.Date;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 08/12, point 6 : badge d'evolution de la classe ABC, verifie par ses regles sur 20 000 cas tires au hasard
 * (graine fixe) et sur des cas choisis. Regles (oracle ecrit ici, independant du code) :
 * <ul>
 * <li>pas de classe : aucun badge ;</li>
 * <li>dernier changement = derniere ecriture de la classe (meme reclassement) : montee si la nouvelle lettre precede
 * l'ancienne (A avant B avant C), sinon descente ; texte « avant → apres (mois) » ;</li>
 * <li>reclasse depuis sans changement : maintien, « apres depuis mois » ;</li>
 * <li>aucun changement connu : maintien « X maintenue » seulement si reclasse apres le debut du suivi, sinon rien
 * ;</li>
 * <li>historique qui ne finit pas sur la classe enregistree, ou ancienne = nouvelle : aucun badge ;</li>
 * <li>« Si appliqué » : monte / descend / maintien selon l'ordre des lettres, vide si l'une manque ;
 * antisymetrique.</li>
 * </ul>
 */
class EvolutionAbcCoherenceTest {

    private static final String[] L = { "", "A", "B", "C" };
    private static final String[] MOIS = { "janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.",
            "oct.", "nov.", "déc." };

    private static Date jour(int annee, int mois, int j, int h, int m, int s) {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(annee, mois - 1, j, h, m, s);
        return c.getTime();
    }

    private static String moisAttendu(Date d, Date aujourdhui) {
        Calendar c = Calendar.getInstance();
        c.setTime(d);
        Calendar a = Calendar.getInstance();
        a.setTime(aujourdhui);
        String m = MOIS[c.get(Calendar.MONTH)];
        return c.get(Calendar.YEAR) == a.get(Calendar.YEAR) ? m : m + " " + c.get(Calendar.YEAR);
    }

    @Test
    void casChoisis() {
        Date auj = jour(2026, 12, 9, 10, 0, 0);
        Date debut = jour(2026, 12, 8, 23, 0, 0);
        Date dec = jour(2026, 12, 1, 2, 30, 0);
        // descente A -> B au reclassement du 01/12
        EvolutionAbc e = EvolutionAbc.calculer("B", "A", "B", dec, "AUTO", dec, debut, auj);
        assertEquals("descend", e.sens);
        assertEquals("A → B (déc.)", e.texte);
        assertTrue(e.infobulle.contains("01/12/2026") && e.infobulle.contains("reclassement automatique"), e.infobulle);
        // montee C -> A appliquee depuis l'ecran
        e = EvolutionAbc.calculer("ABC_CLASSE_A", "C", "A", dec, "APPLIQUER", dec, debut, auj);
        assertEquals("monte", e.sens);
        assertEquals("C → A (déc.)", e.texte);
        assertTrue(e.infobulle.contains("appliqué depuis l'écran ABC"), e.infobulle);
        // reclasse en janvier sans changement : maintien « B depuis déc. »
        Date janv = jour(2027, 1, 1, 2, 30, 0);
        e = EvolutionAbc.calculer("B", "A", "B", dec, "AUTO", janv, debut, jour(2027, 1, 2, 9, 0, 0));
        assertEquals("maintien", e.sens);
        assertEquals("B depuis déc. 2026", e.texte);
        // meme ecriture a une seconde pres : toujours la fleche
        e = EvolutionAbc.calculer("B", "A", "B", dec, "AUTO", new Date(dec.getTime() + 1000), debut, auj);
        assertEquals("descend", e.sens);
        // pas de changement connu, reclasse apres le debut du suivi : « A maintenue »
        e = EvolutionAbc.calculer("A", null, null, null, null, jour(2027, 1, 1, 2, 30, 0), debut, auj);
        assertEquals("maintien", e.sens);
        assertEquals("A maintenue", e.texte);
        // depart sans fleche : classe posee avant le debut du suivi, ou suivi inconnu
        assertEquals("", EvolutionAbc.calculer("A", null, null, null, null, dec, debut, auj).sens);
        assertEquals("", EvolutionAbc.calculer("A", null, null, null, null, janv, null, auj).sens);
        // pas de classe, ou historique incoherent avec la classe enregistree
        assertEquals("", EvolutionAbc.calculer("", "A", "B", dec, "AUTO", dec, debut, auj).sens);
        assertEquals("", EvolutionAbc.calculer("C", "A", "B", dec, "AUTO", dec, debut, auj).sens);
        assertEquals("", EvolutionAbc.calculer("B", "B", "B", dec, "AUTO", dec, debut, auj).sens);
        // premiere classification : pas de fleche, puis « A depuis déc. »
        assertEquals("", EvolutionAbc.calculer("A", "", "A", dec, "APPLIQUER", dec, debut, auj).sens);
        e = EvolutionAbc.calculer("A", "", "A", dec, "AUTO", janv, debut, jour(2027, 1, 2, 9, 0, 0));
        assertEquals("maintien", e.sens);
        assertEquals("A depuis déc. 2026", e.texte);
        assertTrue(e.infobulle.contains("première classification"), e.infobulle);
        // Si applique
        assertEquals("monte", EvolutionAbc.siApplique("B", "A"));
        assertEquals("descend", EvolutionAbc.siApplique("ABC_CLASSE_A", "C"));
        assertEquals("maintien", EvolutionAbc.siApplique("C", "C"));
        assertEquals("", EvolutionAbc.siApplique("", "A"));
        assertEquals("", EvolutionAbc.siApplique("B", ""));
    }

    @Test
    void reglesSurVingtMilleCas() {
        Random r = new Random(20261209L);
        Date debut = jour(2026, 12, 8, 23, 0, 0);
        int fleches = 0, maintiens = 0, riens = 0;
        for (int i = 0; i < 20000; i++) {
            String classe = L[r.nextInt(4)];
            boolean histo = r.nextInt(3) > 0;
            String av = histo ? L[r.nextInt(4)] : null; // "" = premiere classification
            String ap = histo ? (r.nextInt(5) == 0 ? L[1 + r.nextInt(3)] : classe) : null;
            Date auj = jour(2026 + r.nextInt(2), 1 + r.nextInt(12), 1 + r.nextInt(28), r.nextInt(24), 0, 0);
            Date changement = histo
                    ? new Date(auj.getTime() - (long) r.nextInt(400) * 86400000L - r.nextInt(86400) * 1000L) : null;
            Date maj;
            int choix = r.nextInt(4);
            if (histo && choix == 0) {
                maj = changement; // meme ecriture
            } else if (histo && choix == 1) {
                maj = new Date(changement.getTime() + r.nextInt(2000)); // meme ecriture, arrondi
            } else if (choix == 2) {
                maj = null;
            } else {
                maj = new Date(auj.getTime() - (long) r.nextInt(60) * 86400000L);
                if (histo && maj.before(changement)) {
                    maj = new Date(changement.getTime() + 86400000L);
                }
            }
            Date dbt = r.nextBoolean() ? debut : (r.nextBoolean() ? null : new Date(auj.getTime() - 86400000L * 30));
            String origine = r.nextBoolean() ? "AUTO" : "APPLIQUER";
            String cle = (r.nextBoolean() ? "ABC_CLASSE_" : "") + classe;
            EvolutionAbc e = EvolutionAbc.calculer(classe.isEmpty() ? (r.nextBoolean() ? null : "") : cle, av, ap,
                    changement, origine, maj, dbt, auj);

            String sens, texte;
            if (classe.isEmpty()) {
                sens = "";
                texte = "";
            } else if (histo) {
                boolean memeEcriture = maj == null || changement.getTime() >= maj.getTime() - 2000;
                if (!ap.equals(classe) || av.equals(ap)) {
                    sens = "";
                    texte = "";
                } else if (av.isEmpty()) {
                    sens = memeEcriture ? "" : "maintien";
                    texte = memeEcriture ? "" : ap + " depuis " + moisAttendu(changement, auj);
                } else if (maj == null || changement.getTime() >= maj.getTime() - 2000) {
                    sens = ap.charAt(0) < av.charAt(0) ? "monte" : "descend";
                    texte = av + " → " + ap + " (" + moisAttendu(changement, auj) + ")";
                } else {
                    sens = "maintien";
                    texte = ap + " depuis " + moisAttendu(changement, auj);
                }
            } else if (maj != null && dbt != null && maj.after(dbt)) {
                sens = "maintien";
                texte = classe + " maintenue";
            } else {
                sens = "";
                texte = "";
            }
            assertEquals(sens, e.sens, "cas " + i);
            assertEquals(texte, e.texte, "cas " + i);
            assertEquals(sens.isEmpty(), e.infobulle.isEmpty(), "cas " + i + " infobulle");
            if (sens.equals("monte") || sens.equals("descend")) {
                fleches++;
                assertTrue(e.infobulle.contains(origine.equals("APPLIQUER") ? "écran ABC" : "automatique"), "cas " + i);
            } else if (sens.equals("maintien")) {
                maintiens++;
            } else {
                riens++;
            }

            // Si applique : ordre des lettres, antisymetrie
            String x = L[r.nextInt(4)], y = L[r.nextInt(4)];
            String s = EvolutionAbc.siApplique(x, y), inverse = EvolutionAbc.siApplique(y, x);
            String attendu = x.isEmpty() || y.isEmpty() ? ""
                    : (x.equals(y) ? "maintien" : (y.compareTo(x) < 0 ? "monte" : "descend"));
            assertEquals(attendu, s, x + "->" + y);
            assertEquals(s.equals("monte") ? "descend" : s.equals("descend") ? "monte" : s, inverse, y + "->" + x);
        }
        // jeu varie : chaque issue est representee
        assertTrue(fleches > 1000 && maintiens > 1000 && riens > 1000, fleches + "/" + maintiens + "/" + riens);
    }
}
