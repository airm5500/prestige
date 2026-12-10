/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.repo;

import dal.Laboratoire;
import dal.enumeration.Statut;
import java.time.LocalDateTime;
import java.util.UUID;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;

/**
 *
 * @author koben
 */
@Stateless
public class LaboratoireRepo extends AbstractRepoImpl<Laboratoire> {

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @Override
    protected EntityManager getEntityManager() {
        return em;
    }

    public LaboratoireRepo() {
        super(Laboratoire.class);
    }

    /**
     * Creation ou modification depuis l'ecran « Laboratoire produits » (POST v1/laboratoireproduits).
     * <p>
     * Defaut du 09/12 : le laboratoire recoit un identifiant tire au hasard des sa construction ; envoye sans « id »
     * ({"libelle":"..."}), il etait pris pour une modification d'une ligne inexistante, rien n'etait ecrit et la
     * reponse disait « succes ». Desormais : identifiant connu en base = modification de cette ligne, sinon creation
     * sous un identifiant neuf. Libelle sans espaces autour, obligatoire, et refuse s'il est deja pris par un autre
     * laboratoire (la base, en utf8mb3_general_ci, ignore la casse, les accents et les espaces de fin).
     * </p>
     */
    public ResultatEnregistrement enregistrer(Laboratoire recu) {
        String libelle = recu.getLibelle() == null ? "" : recu.getLibelle().trim();
        if (libelle.isEmpty()) {
            return ResultatEnregistrement.refus("Le libellé est obligatoire.");
        }
        Laboratoire existant = StringUtils.isBlank(recu.getId()) ? null
                : getEntityManager().find(Laboratoire.class, recu.getId());
        String idExclu = existant == null ? "" : existant.getId();
        boolean pris = !getEntityManager()
                .createQuery("SELECT o.id FROM Laboratoire o WHERE o.libelle = :libelle AND o.id <> :id", String.class)
                .setParameter("libelle", libelle).setParameter("id", idExclu).setMaxResults(1).getResultList()
                .isEmpty();
        if (pris) {
            return ResultatEnregistrement.refus("Le laboratoire « " + libelle + " » existe déjà.");
        }
        if (existant == null) {
            Laboratoire neuf = new Laboratoire().libelle(libelle);
            neuf.setId(UUID.randomUUID().toString());
            this.save(neuf);
            return ResultatEnregistrement.succes(neuf);
        }
        existant.setLibelle(libelle);
        existant.setModifiedAt(LocalDateTime.now());
        existant.setStatus(Statut.ENABLE);
        return ResultatEnregistrement.succes(existant);
    }

    /** ancien point d'entree : le laboratoire enregistre, ou null s'il est refuse */
    public Laboratoire saveOrUpdate(Laboratoire laboratoire) {
        ResultatEnregistrement r = enregistrer(laboratoire);
        return r.isSucces() ? (Laboratoire) r.getEntite() : null;
    }

    /**
     * Suppression depuis l'ecran (icone « Supprimer », confirmee dans l'icone). Defaut preexistant releve le 09/12 : le
     * laboratoire rattache a des produits etait retire, puis la base refusait a la validation (cle etrangere de
     * t_famille) : erreur 500 a l'ecran. La suppression est maintenant refusee avant la base, avec le nombre de
     * produits.
     */
    public ResultatEnregistrement retirer(String id) {
        Laboratoire ligne = StringUtils.isBlank(id) ? null : getEntityManager().find(Laboratoire.class, id);
        if (ligne == null) {
            return ResultatEnregistrement.refus("Laboratoire introuvable : il a peut-être déjà été supprimé.");
        }
        long produits = getEntityManager()
                .createQuery("SELECT COUNT(o) FROM TFamille o WHERE o.laboratoire.id = :id", Long.class)
                .setParameter("id", id).getSingleResult();
        if (produits > 0) {
            return ResultatEnregistrement.refus("Suppression impossible : le laboratoire « " + ligne.getLibelle()
                    + " » est rattaché à " + produits + (produits > 1 ? " produits." : " produit."));
        }
        getEntityManager().remove(ligne);
        return ResultatEnregistrement.succes(ligne);
    }

    /** ancien point d'entree : 1 si la ligne est supprimee, 0 si elle est refusee ou introuvable */
    @Override
    public int deleteById(String id) {
        return retirer(id).isSucces() ? 1 : 0;
    }
}
